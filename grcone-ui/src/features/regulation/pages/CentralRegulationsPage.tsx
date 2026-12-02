import { CatalogSelectionProvider } from "@/shared/components/CatalogSelection";
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BusyIndicator, Dialog, MessageStrip } from "@ui5/webcomponents-react";
import "@ui5/webcomponents-fiori/dist/FlexibleColumnLayout.js";

import { useCatalogActionPermissions } from "@/features/central-catalog/security/catalogPermissions";
import { toDocumentAggregateDraftError, type DocumentAggregateDraftError } from "@/features/document";
import { DeleteConfirmDialog } from "@/shared/components/DeleteConfirmDialog";
import { ModalDialogHeader } from "@/shared/components/ModalDialogHeader";
import { useUnsavedChangesGuard } from "@/shared/hooks/useUnsavedChangesGuard";
import CentralRegulationListReport from "../components/CentralRegulationListReport";
import CentralRegulationSummaryPanel from "../components/CentralRegulationSummaryPanel";
import type { RegulationParentCandidate } from "../domain/centralRegulation.model";
import type {
  CentralRegulationAnyDetail,
  CentralRegulationDetail,
  CentralRegulationGroupDetail,
  CentralRegulationGroupSummary,
  CentralRegulationNodeType,
  CentralRegulationRequirementDetail,
  CentralRegulationRequirementSummary,
  CentralRegulationSummary,
} from "../domain/centralRegulation.model";
import { centralRegulationApi } from "../infra/centralRegulation.api";
import {
  collectRegulationGroupDescendantIds,
  type CentralRegulationTreeNode,
} from "../utils/centralRegulation.tree";
import CentralRegulationObjectPage, {
  type CentralRegulationObjectDraft,
  type CentralRegulationObjectMode,
  type CentralRegulationTabKey,
} from "./CentralRegulationObjectPage";
import "../regulation.css";

type UiDir = "rtl" | "ltr";
type FclLayout = "OneColumn" | "TwoColumnsStartExpanded";

function resolveUiDir(): UiDir {
  if (typeof document === "undefined") return "rtl";
  const htmlDir = document.documentElement.getAttribute("dir");
  if (htmlDir === "rtl" || htmlDir === "ltr") return htmlDir;
  const bodyDir = document.body?.getAttribute("dir") ?? document.body?.dir;
  return bodyDir === "ltr" ? "ltr" : "rtl";
}

function useResolvedUiDir(): UiDir {
  const [dir, setDir] = useState<UiDir>(() => resolveUiDir());
  useEffect(() => {
    if (typeof document === "undefined") return;
    const sync = () => setDir(resolveUiDir());
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["dir"],
    });
    if (document.body) {
      observer.observe(document.body, { attributes: true, attributeFilter: ["dir"] });
    }
    return () => observer.disconnect();
  }, []);
  return dir;
}

function isOwnDialogCloseEvent(event: unknown) {
  const candidate = event as {
    target?: EventTarget | null;
    currentTarget?: EventTarget | null;
  };
  return Boolean(
    candidate.target &&
      candidate.currentTarget &&
      candidate.target === candidate.currentTarget,
  );
}

function detailParentId(
  type: CentralRegulationNodeType,
  value: CentralRegulationAnyDetail,
): string | null {
  return type === "GROUP"
    ? (value as CentralRegulationGroupDetail).parentGroupId
    : type === "REGULATION"
      ? (value as CentralRegulationDetail).regulationGroupId
      : (value as CentralRegulationRequirementDetail).regulationId;
}

function detailToNode(
  type: CentralRegulationNodeType,
  value: CentralRegulationAnyDetail,
): CentralRegulationTreeNode {
  return {
    id: value.id,
    code: value.code,
    title: value.title,
    type,
    status: value.status,
    parentId: detailParentId(type, value),
    sortOrder: value.sortOrder,
    children: [],
  };
}

export default function CentralRegulationsPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const linkedRegulationId = searchParams.get("regulationId");
  const linkedRequirementId = searchParams.get("requirementId");
  const openedLinkedRegulation = useRef<string | null>(null);
  const appDir = useResolvedUiDir();
  const permissions = useCatalogActionPermissions("CENTRAL_REGULATION");
  const [groups, setGroups] = useState<CentralRegulationGroupSummary[]>([]);
  const [regulations, setRegulations] = useState<CentralRegulationSummary[]>([]);
  const [requirements, setRequirements] = useState<CentralRegulationRequirementSummary[]>([]);
  const [selectedNode, setSelectedNode] = useState<CentralRegulationTreeNode | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<CentralRegulationAnyDetail | null>(null);
  const [searchText, setSearchText] = useState("");
  const [expansionAnchorId, setExpansionAnchorId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [objectError, setObjectError] = useState<string | null>(null);
  const [documentError, setDocumentError] = useState<DocumentAggregateDraftError | null>(null);
  const [dirty, setDirty] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<CentralRegulationObjectMode>("view");
  const [modalType, setModalType] = useState<CentralRegulationNodeType>("GROUP");
  const [modalValue, setModalValue] = useState<CentralRegulationAnyDetail | null>(null);
  const [modalParentId, setModalParentId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CentralRegulationTabKey>("general");
  const [deleteCandidate, setDeleteCandidate] = useState<CentralRegulationTreeNode | null>(null);
  const [leaveConfirmationOpen, setLeaveConfirmationOpen] = useState(false);
  const listGeneration = useRef(0);
  const detailGeneration = useRef(0);
  const pendingLeaveActionRef = useRef<(() => void) | null>(null);
  const { blocker } = useUnsavedChangesGuard(dirty);

  const mapError = useCallback(
    (error: unknown, fallbackKey: string, type?: CentralRegulationNodeType) => {
      const candidate = error as { code?: string; message?: string } | null;
      const code = candidate?.code ?? candidate?.message;
      switch (code) {
        case "HIERARCHY_BUSY": return t("regulation.errors.hierarchyBusy");
      case "PROFILE_BUSY": return t("regulation.errors.profileBusy");
      case "PROFILE_READ_ONLY":
      case "PROFILE_ACCESS_DENIED": return t("regulation.errors.profileReadOnly");
      case "DUPLICATE_BUSINESS_KEY":
          return t(type === "GROUP" ? "regulation.errors.duplicateGroupCode" : "regulation.errors.duplicateCode");
        case "DUPLICATE_RELATION":
          return t("requirementControlAssignment.errors.duplicate");
        case "REQUIREMENT_CONTROL_ASSIGNMENT_ENDPOINT_NOT_ACTIVE":
          return t("requirementControlAssignment.errors.endpointInactive");
        case "REQUIREMENT_CONTROL_ASSIGNMENT_CHANGE_INVALID":
          return t("requirementControlAssignment.errors.invalidChange");
        case "INVALID_REQUIREMENT_DRAFT":
          return t("regulation.requirements.invalidDraft");
        case "MASTER_DATA_NOT_FOUND":
        case "NOT_FOUND":
        case "PARENT_NOT_FOUND":
          return t("regulation.errors.notFound");
        case "VERSION_CONFLICT":
          return t("regulation.errors.versionConflict");
        case "INVALID_PARENT":
        case "INVALID_HIERARCHY_MOVE":
        case "HIERARCHY_CYCLE":
        case "HIERARCHY_SELF_PARENT":
          return t("regulation.errors.invalidParent");
        case "DEPENDENCY_EXISTS":
          return t("regulation.errors.dependencies");
        default:
          return t(fallbackKey);
      }
    },
    [t],
  );

  const requestLeave = useCallback(
    (action: () => void) => {
      if (!dirty) {
        action();
        return;
      }
      pendingLeaveActionRef.current = action;
      setLeaveConfirmationOpen(true);
    },
    [dirty],
  );

  const stay = useCallback(() => {
    if (blocker.state === "blocked") blocker.reset();
    pendingLeaveActionRef.current = null;
    setLeaveConfirmationOpen(false);
  }, [blocker]);

  const confirmLeave = useCallback(() => {
    const action = pendingLeaveActionRef.current;
    pendingLeaveActionRef.current = null;
    setLeaveConfirmationOpen(false);
    setDirty(false);
    if (blocker.state === "blocked") blocker.proceed();
    else action?.();
  }, [blocker]);

  const loadRows = useCallback(async () => {
    const request = ++listGeneration.current;
    setBusy(true);
    try {
      const [nextGroups, nextRegulations, nextRequirements] = await Promise.all([
        centralRegulationApi.listGroups(),
        centralRegulationApi.listRegulations(),
        centralRegulationApi.listRequirements(),
      ]);
      if (request !== listGeneration.current) return false;
      setGroups(nextGroups);
      setRegulations(nextRegulations);
      setRequirements(nextRequirements);
      setPageError(null);
      return true;
    } catch (error) {
      if (request === listGeneration.current) {
        setPageError(mapError(error, "regulation.errors.loadList"));
      }
      return false;
    } finally {
      if (request === listGeneration.current) setBusy(false);
    }
  }, [mapError]);

  const fetchDetail = useCallback(
    async (type: CentralRegulationNodeType, id: string) => {
      switch (type) {
        case "GROUP":
          return centralRegulationApi.group(id);
        case "REGULATION":
          return centralRegulationApi.regulation(id);
        case "REQUIREMENT":
          return centralRegulationApi.requirement(id);
      }
    },
    [],
  );

  const loadDetail = useCallback(
    async (node: CentralRegulationTreeNode) => {
      const request = ++detailGeneration.current;
      setBusy(true);
      try {
        const detail = await fetchDetail(node.type, node.id);
        if (request !== detailGeneration.current) return null;
        setPageError(null);
        return detail;
      } catch (error) {
        if (request === detailGeneration.current) {
          setPageError(mapError(error, "regulation.errors.loadDetail"));
        }
        return null;
      } finally {
        if (request === detailGeneration.current) setBusy(false);
      }
    },
    [fetchDetail, mapError],
  );

  useEffect(() => {
    void loadRows();
    return () => {
      listGeneration.current += 1;
      detailGeneration.current += 1;
    };
  }, [loadRows]);

  const selectNode = useCallback(
    (node: CentralRegulationTreeNode) => {
      requestLeave(() => {
        setSelectedNode(node);
        setExpansionAnchorId(node.id);
        setSelectedDetail(null);
        setObjectError(null);
        setDocumentError(null);
        void (async () => {
          const detail = await loadDetail(node);
          if (detail) setSelectedDetail(detail);
        })();
      });
    },
    [loadDetail, requestLeave],
  );

  useEffect(() => {
    const linkedId = linkedRequirementId ?? linkedRegulationId;
    if (!linkedId || openedLinkedRegulation.current === linkedId) return;
    const requirement = linkedRequirementId ? requirements.find(item => item.id === linkedRequirementId) : null;
    const regulation = !linkedRequirementId ? regulations.find(item => item.id === linkedRegulationId) : null;
    if (!requirement && !regulation) return;
    openedLinkedRegulation.current = linkedId;
    const node: CentralRegulationTreeNode = requirement
      ? { ...requirement, type: "REQUIREMENT", parentId: requirement.regulationId, children: [] }
      : { ...regulation!, type: "REGULATION", parentId: regulation!.regulationGroupId, children: [] };
    requestLeave(() => {
      setSelectedNode(node); setExpansionAnchorId(node.id);
      void loadDetail(node).then(detail => {
        if (!detail) return;
        setSelectedDetail(detail); setModalValue(detail); setModalType(node.type);
        setModalParentId(node.parentId); setModalMode("view"); setActiveTab("general"); setModalOpen(true);
      });
    });
  }, [linkedRegulationId, linkedRequirementId, loadDetail, regulations, requestLeave, requirements]);

  const allowedCreateTypes = useMemo<CentralRegulationNodeType[]>(() => {
    if (!selectedNode) return ["GROUP"];
    if (selectedNode.type === "GROUP") return ["GROUP", "REGULATION"];
    if (selectedNode.type === "REGULATION") return ["REQUIREMENT"];
    return selectedNode.parentId ? ["REQUIREMENT"] : [];
  }, [selectedNode]);

  const startCreate = useCallback(
    (type: CentralRegulationNodeType) => {
      requestLeave(() => {
        let parentId: string | null = null;
        if (type === "GROUP") {
          parentId = selectedNode?.type === "GROUP" ? selectedNode.id : null;
        } else if (type === "REGULATION") {
          if (selectedNode?.type !== "GROUP") return;
          parentId = selectedNode.id;
        } else {
          if (selectedNode?.type === "REGULATION") {
            parentId = selectedNode.id;
          } else if (selectedNode?.type === "REQUIREMENT") {
            parentId = selectedNode.parentId;
          } else {
            return;
          }
          if (!parentId) return;
        }
        setModalType(type);
        setModalParentId(parentId);
        setModalValue(null);
        setModalMode("create");
        setActiveTab("general");
        setObjectError(null);
        setDocumentError(null);
        setModalOpen(true);
      });
    },
    [requestLeave, selectedNode],
  );

  const showSelected = useCallback(() => {
    if (!selectedNode || !selectedDetail) return;
    requestLeave(() => {
      setModalType(selectedNode.type);
      setModalParentId(selectedNode.parentId);
      setModalValue(selectedDetail);
      setModalMode("view");
      setActiveTab("general");
      setObjectError(null);
      setDocumentError(null);
      setModalOpen(true);
    });
  }, [requestLeave, selectedDetail, selectedNode]);

  const editSelected = useCallback(() => {
    if (!selectedNode || !selectedDetail) return;
    setModalType(selectedNode.type);
    setModalParentId(selectedNode.parentId);
    setModalValue(selectedDetail);
    setModalMode("edit");
    setObjectError(null);
    setDocumentError(null);
    setModalOpen(true);
  }, [selectedDetail, selectedNode]);

  const closeObject = useCallback(() => {
    requestLeave(() => {
      setDirty(false);
      setModalOpen(false);
      setModalValue(null);
      setObjectError(null);
      setDocumentError(null);
      setActiveTab("general");
    });
  }, [requestLeave]);

  const submit = useCallback(
    async (draft: CentralRegulationObjectDraft) => {
      setBusy(true);
      setObjectError(null);
      setDocumentError(null);
      try {
        let detail: CentralRegulationAnyDetail;
        let changedRequirements: CentralRegulationRequirementDetail[] = [];
        const base = { title: draft.title, description: draft.description, validFrom: draft.validFrom, validTo: draft.validTo, documents: draft.documents };
        if (modalMode === "create") {
          const command = { ...base, code: draft.code, sortOrder: 0 };
          if (modalType === "GROUP") detail = (await centralRegulationApi.createGroup({ ...command, parentGroupId: draft.parentId })).entity;
          else {
            if (!draft.parentId) throw new Error("PARENT_NOT_FOUND");
            if (modalType === "REGULATION") {
              const result = await centralRegulationApi.createRegulation({ ...command, regulationGroupId: draft.parentId, requirementChanges: draft.requirementChanges });
              detail = result.entity; changedRequirements = result.requirements ?? [];
            } else detail = (await centralRegulationApi.createRequirement({ ...command, regulationId: draft.parentId })).entity;
          }
        } else {
          const current = modalValue!;
          const command = { ...base, version: current.version, status: draft.status, sortOrder: current.sortOrder };
          if (modalType === "GROUP") detail = (await centralRegulationApi.updateGroup(current.id, { ...command, parentChange: { parentGroupId: draft.parentId } })).entity;
          else {
            if (!draft.parentId) throw new Error("PARENT_NOT_FOUND");
            if (modalType === "REGULATION") {
              const result = await centralRegulationApi.updateRegulation(current.id, { ...command, parentChange: { regulationGroupId: draft.parentId }, requirementChanges: draft.requirementChanges });
              detail = result.entity; changedRequirements = result.requirements ?? [];
            } else detail = (await centralRegulationApi.updateRequirement(current.id, {
              ...command,
              parentChange: { regulationId: draft.parentId },
              controlsToAdd: draft.controlsToAdd.length ? draft.controlsToAdd : undefined,
            })).entity;
          }
        }
        setDirty(false);
        if (changedRequirements.length) setRequirements(previous => {
          const merged = new Map(previous.map(row => [row.id, row]));
          for (const row of changedRequirements) if (!merged.has(row.id) || merged.get(row.id)!.version <= row.version) merged.set(row.id, row);
          return [...merged.values()].filter(row => row.status !== "DELETED");
        });
        void loadRows();
        const node = detailToNode(modalType, detail);
        setSelectedNode(node);
        setSelectedDetail(detail);
        setExpansionAnchorId(node.parentId ?? node.id);
        setModalValue(detail);
        setModalParentId(node.parentId);
        setModalMode("view");
        return true;
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        if (code === "DUPLICATE_RELATION" || code?.startsWith("REQUIREMENT_CONTROL_ASSIGNMENT_")) {
          setActiveTab("controls");
        }
        setDocumentError(toDocumentAggregateDraftError(error));
        setObjectError(
          mapError(
            error,
            modalMode === "create"
              ? "regulation.errors.create"
              : "regulation.errors.update",
            modalType,
          ),
        );
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadRows, mapError, modalMode, modalType, modalValue],
  );

  const clearSelection = useCallback(() => {
    requestLeave(() => {
      setSelectedNode(null);
      setSelectedDetail(null);
      setExpansionAnchorId(null);
    });
  }, [requestLeave]);

  const confirmDelete = useCallback(async () => {
    if (!deleteCandidate || !selectedDetail || deleteCandidate.id !== selectedDetail.id) return;
    setBusy(true);
    try {
      if (deleteCandidate.type === "GROUP") {
        await centralRegulationApi.groupLifecycle(
          deleteCandidate.id,
          "delete",
          selectedDetail.version,
        );
      } else if (deleteCandidate.type === "REGULATION") {
        await centralRegulationApi.regulationLifecycle(
          deleteCandidate.id,
          "delete",
          selectedDetail.version,
        );
      } else {
        await centralRegulationApi.requirementLifecycle(
          deleteCandidate.id,
          "delete",
          selectedDetail.version,
        );
      }
      setDeleteCandidate(null);
      setSelectedNode(null);
      setSelectedDetail(null);
      setExpansionAnchorId(null);
      await loadRows();
    } catch (error) {
      setDeleteCandidate(null);
      setPageError(mapError(error, "regulation.errors.delete"));
    } finally {
      setBusy(false);
    }
  }, [deleteCandidate, loadRows, mapError, selectedDetail]);

  const labelById = useCallback(
    (id: string | null | undefined) => {
      if (!id) return "";
      const row = [...groups, ...regulations].find((candidate) => candidate.id === id);
      return row ? `${row.code} — ${row.title}` : id;
    },
    [groups, regulations],
  );

  const modalCurrentId = modalMode === "create" ? null : modalValue?.id ?? null;
  const modalGroupDescendants = useMemo(
    () =>
      modalType === "GROUP" && modalCurrentId
        ? collectRegulationGroupDescendantIds(groups, modalCurrentId)
        : new Set<string>(),
    [groups, modalCurrentId, modalType],
  );

  const parentCandidates = useMemo<RegulationParentCandidate[]>(() => {
    if (modalType === "GROUP") {
      return groups
        .filter(
          (row) =>
            row.id !== modalCurrentId && !modalGroupDescendants.has(row.id),
        )
        .map((row) => ({ id: row.id, code: row.code, title: row.title, status: row.status }));
    }
    if (modalType === "REGULATION") {
      return groups.map((row) => ({ id: row.id, code: row.code, title: row.title, status: row.status }));
    }
    return regulations.map((row) => ({ id: row.id, code: row.code, title: row.title, status: row.status }));
  }, [groups, modalCurrentId, modalGroupDescendants, modalType, regulations]);

  const selectedParentLabel = labelById(selectedNode?.parentId);
  const fclLayout: FclLayout = selectedDetail ? "TwoColumnsStartExpanded" : "OneColumn";
  const typeKey =
    modalType === "GROUP"
      ? "group"
      : modalType === "REGULATION"
        ? "regulation"
        : "requirement";
  const typeLabel = t(`regulation.nodeType.${typeKey}`);
  const dialogTitle = t(`regulation.dialog.${modalMode}`, { type: typeLabel });

  const startColumn = createElement(
    "div",
    { slot: "startColumn", dir: appDir, className: "regulationFclColumn" },
    <CentralRegulationListReport
      groups={groups}
      regulations={regulations}
      requirements={requirements}
      selectedId={selectedNode?.id ?? null}
      expansionAnchorId={expansionAnchorId}
      searchText={searchText}
      busy={busy}
      error={!modalOpen ? pageError : null}
      canCreate={permissions.create}
      canDelete={permissions.delete}
      allowedCreateTypes={allowedCreateTypes}
      onErrorClose={() => setPageError(null)}
      onSearchTextChange={setSearchText}
      onCreate={startCreate}
      onShow={showSelected}
      onDelete={() => selectedNode && setDeleteCandidate(selectedNode)}
      onSelect={selectNode}
    />,
  );

  const midColumn =
    selectedNode && selectedDetail
      ? createElement(
          "div",
          { slot: "midColumn", dir: appDir, className: "regulationFclColumn" },
          <CentralRegulationSummaryPanel
            node={selectedNode}
            value={selectedDetail}
            parentLabel={selectedParentLabel}
            busy={busy}
            canEdit={permissions.update}
            onEdit={editSelected}
            onCancel={clearSelection}
          />,
        )
      : null;

  const handleDialogClose = useCallback(
    (event: unknown) => {
      if (isOwnDialogCloseEvent(event)) closeObject();
    },
    [closeObject],
  );

  const bulkDeleteItems = [
    ...groups.map((row) => ({ key: row.id, parentKey: row.parentGroupId, label: `${row.code} — ${row.title}`,
      remove: () => centralRegulationApi.groupLifecycle(row.id, "delete", row.version) })),
    ...regulations.map((row) => ({ key: row.id, parentKey: row.regulationGroupId, label: `${row.code} — ${row.title}`,
      remove: () => centralRegulationApi.regulationLifecycle(row.id, "delete", row.version) })),
    ...requirements.map((row) => ({ key: row.id, parentKey: row.regulationId, label: `${row.code} — ${row.title}`,
      remove: () => centralRegulationApi.requirementLifecycle(row.id, "delete", row.version) })),
  ];

  return (
    <CatalogSelectionProvider items={bulkDeleteItems} enabled={permissions.delete} busy={busy}
      onBusyChange={setBusy} reload={loadRows} reloadOrder={async () => { try { if (selectedNode) setSelectedDetail(await fetchDetail(selectedNode.type, selectedNode.id)); } finally { await loadRows(); } }} mapError={(error) => mapError(error, "regulation.errors.delete")} beforeDelete={requestLeave}
      onDeleted={(keys) => {
        if (selectedNode && keys.has(selectedNode.id)) { setSelectedNode(null); setSelectedDetail(null); }
        if (expansionAnchorId && keys.has(expansionAnchorId)) setExpansionAnchorId(null);
      }}>
      {createElement(
        "ui5-flexible-column-layout",
        {
          layout: fclLayout,
          dir: appDir,
          "disable-resizing": true,
          className: "regulationFcl",
        },
        startColumn,
        midColumn,
      )}

      <Dialog
        open={modalOpen}
        accessibleName={dialogTitle}
        className="regulationObjectDialog catalogObjectDialog"
        onClose={handleDialogClose}
      >
        <ModalDialogHeader title={dialogTitle} onClose={closeObject} />
        <div data-catalog-dialog-content className="regulationDialogContent" dir={appDir}>
          {modalMode === "create" || modalValue ? (
            <CentralRegulationObjectPage
              key={`${modalMode === "create" ? "create" : modalValue?.id}:${modalType}:${modalMode}`}
              mode={modalMode}
              nodeType={modalType}
              value={modalMode === "create" ? null : modalValue}
              initialParentId={modalParentId}
              parentCandidates={parentCandidates}
              activeTab={activeTab}
              busy={busy}
              permissions={permissions}
              error={objectError}
              documentError={documentError}
              onErrorClose={() => setObjectError(null)}
              onSubmit={submit}
              onCancel={closeObject}
              onEdit={() => setModalMode("edit")}
              onActiveTabChange={setActiveTab}
              onDirtyChange={setDirty}
              requirements={requirements.filter(row => row.regulationId === modalValue?.id)}
            />
          ) : busy ? (
            <BusyIndicator active delay={0} />
          ) : (
            <MessageStrip design="Information" hideCloseButton>
              {t("regulation.errors.notFound")}
            </MessageStrip>
          )}
        </div>
      </Dialog>

      <DeleteConfirmDialog
        open={leaveConfirmationOpen || blocker.state === "blocked"}
        title={t("common.unsavedChanges.title", { defaultValue: "تغییرات ذخیره‌نشده" })}
        message={t("common.unsavedChanges.message", {
          defaultValue: "تغییرات ذخیره‌نشده نادیده گرفته شود؟",
        })}
        confirmText={t("common.unsavedChanges.leave", { defaultValue: "خروج" })}
        cancelText={t("common.unsavedChanges.stay", { defaultValue: "ماندن" })}
        loading={false}
        onClose={stay}
        onConfirm={confirmLeave}
      />

      <DeleteConfirmDialog
        open={Boolean(deleteCandidate)}
        title={t("regulation.delete.title")}
        message={t("regulation.delete.confirm", {
          title: deleteCandidate?.title ?? "",
        })}
        confirmText={t("common.delete", { defaultValue: "حذف" })}
        cancelText={t("common.cancel", { defaultValue: "انصراف" })}
        loading={busy}
        onClose={() => setDeleteCandidate(null)}
        onConfirm={() => void confirmDelete()}
      />
    </CatalogSelectionProvider>
  );
}
