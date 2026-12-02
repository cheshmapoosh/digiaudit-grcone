import { CatalogFormGrid } from "@/shared/components/CatalogFormGrid";
import { CatalogParentHeader } from "@/shared/components/CatalogParentHeader";
import { DialogFooter } from "@/shared/components/DialogFooter";
import { RequirementControlAssignmentsTab, useRequirementControlAssignmentPermissions } from "@/features/requirement-control-assignment";
import type { CentralControlSummary } from "@/features/control/domain/centralControl.model";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CatalogActionButton as Button } from "@/shared/components/CatalogActionButton";
import { Text, ObjectStatus, Input, Label, MessageStrip, Option, Select, Tab, TextArea } from "@ui5/webcomponents-react";

import type { CatalogActionPermissions } from "@/features/central-catalog/security/catalogPermissions";
import {
  DocumentManager,
  EMPTY_PARENT_SAVE_DOCUMENT_DRAFT_STATE,
  toDocumentAggregateRequest,
  type DocumentAggregateDraftError,
  type DocumentAggregateRequest,
  type DocumentLinkTargetType,
  type ParentSaveDocumentDraftState,
} from "@/features/document";
import { DetailTabContainer } from "@/shared/components/DetailTabContainer";
import { PersianDatePicker, type PersianDateDraftState } from "@/shared/components/PersianDatePicker";
import { formatPersianDate } from "@/shared/utils/date.utils";
import RegulationRequirementsTab from "../components/RegulationRequirementsTab";
import { toRegulationRequirementChanges, type RegulationRequirementChange, type RegulationRequirementDraft } from "../domain/regulationRequirementDrafts.model";
import type {
  CentralRegulationAnyDetail,
  CentralRegulationNodeType,
  RegulationParentCandidate,
  CentralRegulationRequirementSummary,
  RequirementControlSelection,
} from "../domain/centralRegulation.model";

export type CentralRegulationObjectMode = "create" | "view" | "edit";
export type CentralRegulationTabKey = "general" | "requirements" | "controls" | "documents";
export type CentralRegulationEditableStatus = "ACTIVE" | "INACTIVE";

export interface CentralRegulationObjectDraft {
  code: string;
  title: string;
  parentId: string | null;
  status: CentralRegulationEditableStatus;
  description: string | null;
  validFrom: string | null;
  validTo: string | null;
  documents: DocumentAggregateRequest;
  definitionDirty: boolean;
  documentsDirty: boolean;
  requirementChanges: RegulationRequirementChange[];
  controlsToAdd: RequirementControlSelection[];
}

interface FormState {
  code: string;
  title: string;
  parentId: string | null;
  status: CentralRegulationEditableStatus;
  description: string;
  validFrom: string;
  validTo: string;
}

interface Props {
  mode: CentralRegulationObjectMode;
  nodeType: CentralRegulationNodeType;
  value: CentralRegulationAnyDetail | null;
  initialParentId: string | null;
  parentCandidates: RegulationParentCandidate[];
  activeTab: CentralRegulationTabKey;
  busy: boolean;
  permissions: CatalogActionPermissions;
  error: string | null;
  documentError: DocumentAggregateDraftError | null;
  onErrorClose: () => void;
  onSubmit: (draft: CentralRegulationObjectDraft) => Promise<boolean>;
  onCancel: () => void;
  onEdit: () => void;
  onActiveTabChange: (tab: CentralRegulationTabKey) => void;
  onDirtyChange: (dirty: boolean) => void;
  requirements?: CentralRegulationRequirementSummary[];
}

const EMPTY_DATE_DRAFT: PersianDateDraftState = {
  draftValue: "",
  valid: true,
  dirty: false,
};

const documentTargetByType: Record<CentralRegulationNodeType, DocumentLinkTargetType> = {
  GROUP: "CENTRAL_REGULATION_GROUP",
  REGULATION: "CENTRAL_REGULATION",
  REQUIREMENT: "CENTRAL_REQUIREMENT",
};

function toForm(
  value: CentralRegulationAnyDetail | null,
  initialParentId: string | null,
  creating = false,
): FormState {
  return {
    code: value?.code ?? "",
    title: value?.title ?? "",
    parentId: initialParentId,
    status: !creating && value?.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
    description: value?.description ?? "",
    validFrom: value?.validFrom ?? "",
    validTo: value?.validTo ?? "",
  };
}

function normalized(form: FormState) {
  return {
    code: form.code.trim().toUpperCase(),
    title: form.title.trim(),
    parentId: form.parentId,
    status: form.status,
    description: form.description.trim(),
    validFrom: form.validFrom.trim(),
    validTo: form.validTo.trim(),
  };
}

function readValue(event: unknown) {
  return (event as { target?: { value?: string } }).target?.value ?? "";
}

function Field({
  label,
  required,
  fullWidth,
  children,
}: {
  label: string;
  required?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={fullWidth ? "regulationField regulationFieldWide" : "regulationField"}>
      <Label showColon required={required}>
        {label}
      </Label>
      {children}
    </div>
  );
}

export default function CentralRegulationObjectPage({
  mode,
  nodeType,
  value,
  initialParentId,
  parentCandidates,
  activeTab,
  busy,
  permissions,
  error,
  documentError,
  onErrorClose,
  onSubmit,
  onCancel,
  onEdit,
  onActiveTabChange,
  onDirtyChange,
  requirements = [],
}: Props) {
  const { t } = useTranslation();
  const assignmentPermissions = useRequirementControlAssignmentPermissions();
  const [form, setForm] = useState<FormState>(() => toForm(value, initialParentId, mode === "create"));
  const [baseline, setBaseline] = useState(() =>
    JSON.stringify(normalized(toForm(value, initialParentId, mode === "create"))),
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [requirementsPending, setRequirementsPending] = useState(false);
  const [requirementsReady, setRequirementsReady] = useState(true);
  const [requirementsDirty, setRequirementsDirty] = useState(false);
  const [requirementChanges, setRequirementChanges] = useState<RegulationRequirementDraft[]>([]);
  const [controlDrafts, setControlDrafts] = useState<CentralControlSummary[]>([]);
  const [controlPickerOpen, setControlPickerOpen] = useState(false);
  const [documents, setDocuments] = useState<ParentSaveDocumentDraftState>(
    EMPTY_PARENT_SAVE_DOCUMENT_DRAFT_STATE,
  );
  const [dateDrafts, setDateDrafts] = useState({
    validFrom: EMPTY_DATE_DRAFT,
    validTo: EMPTY_DATE_DRAFT,
  });
  const scope = `${mode === "create" ? "CREATE" : value?.id ?? "EMPTY"}:${nodeType}:${mode}:${initialParentId ?? "ROOT"}`;
  const scopeRef = useRef(scope);
  const readOnly = mode === "view";
  const invalidDate = !dateDrafts.validFrom.valid || !dateDrafts.validTo.valid;
  const definitionDirty =
    JSON.stringify(normalized(form)) !== baseline ||
    dateDrafts.validFrom.dirty ||
    dateDrafts.validTo.dirty;
  const dirty = definitionDirty || documents.dirty || documents.uploading
    || requirementsPending || requirementsDirty || requirementChanges.length > 0
    || controlPickerOpen || controlDrafts.length > 0;
  const canChangeStatus = mode === "edit" && permissions.lifecycle;
  const canSelectControls = mode === "edit" && permissions.update && assignmentPermissions.create;
  const controlsNotReady = controlPickerOpen || (controlDrafts.length > 0 && (!canSelectControls || form.status !== "ACTIVE"));

  useEffect(() => {
    if (scopeRef.current === scope && dirty) return;
    const next = toForm(value, initialParentId, mode === "create");
    const timer = window.setTimeout(() => {
      setForm(next);
      setBaseline(JSON.stringify(normalized(next)));
      setDocuments(EMPTY_PARENT_SAVE_DOCUMENT_DRAFT_STATE);
      setDateDrafts({ validFrom: EMPTY_DATE_DRAFT, validTo: EMPTY_DATE_DRAFT });
      setValidationError(null);
      setRequirementChanges([]);
      setControlDrafts([]);
      setControlPickerOpen(false);
      setRequirementsPending(false);
      setRequirementsReady(true);
      setRequirementsDirty(false);
      scopeRef.current = scope;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [dirty, initialParentId, mode, scope, value]);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const selectedParent = useMemo(
    () =>
      form.parentId
        ? parentCandidates.find((candidate) => candidate.id === form.parentId) ?? null
        : null,
    [form.parentId, parentCandidates],
  );

  const change = <K extends keyof FormState>(key: K, next: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: next }));

  const validate = () => {
    if (!form.code.trim()) {
      setValidationError(t(nodeType === "GROUP" ? "regulation.validation.groupCodeRequired" : "regulation.validation.codeRequired"));
      return false;
    }
    if (!form.title.trim()) {
      setValidationError(t("regulation.validation.nameRequired"));
      return false;
    }
    if (nodeType !== "GROUP" && !form.parentId) {
      setValidationError(t("regulation.validation.parentRequired"));
      return false;
    }
    if (
      form.parentId &&
      !parentCandidates.some((candidate) => candidate.id === form.parentId)
    ) {
      setValidationError(t("regulation.errors.invalidParent"));
      return false;
    }
    if (invalidDate) {
      setValidationError(t("regulation.validation.invalidDate"));
      return false;
    }
    if (form.validFrom && form.validTo && form.validFrom > form.validTo) {
      setValidationError(t("regulation.validation.invalidValidityRange"));
      return false;
    }
    if (!documents.ready || documents.invalid || documents.uploading) {
      setValidationError(t("regulation.validation.documentsNotReady"));
      onActiveTabChange("documents");
      return false;
    }
    if (requirementsPending || !requirementsReady) {
      onActiveTabChange("requirements");
      return false;
    }
    if (controlsNotReady) {
      onActiveTabChange("controls");
      return false;
    }
    setValidationError(null);
    return true;
  };

  const submit = async () => {
    if (readOnly || !validate()) return;
    const draft: CentralRegulationObjectDraft = {
      code: form.code.trim().toUpperCase(),
      title: form.title.trim(),
      parentId: form.parentId,
      status: mode === "create" ? "ACTIVE" : form.status,
      description: form.description.trim() || null,
      validFrom: form.validFrom || null,
      validTo: form.validTo || null,
      documents: toDocumentAggregateRequest(documents),
      definitionDirty,
      documentsDirty: documents.dirty,
      requirementChanges: nodeType === "REGULATION" ? toRegulationRequirementChanges(requirementChanges) : [],
      controlsToAdd: controlDrafts.map(control => ({ controlId: control.id, version: control.version })),
    };
    if (await onSubmit(draft)) {
      setBaseline(JSON.stringify(normalized(form)));
      onDirtyChange(false);
    }
  };

  const typeKey =
    nodeType === "GROUP"
      ? "group"
      : nodeType === "REGULATION"
        ? "regulation"
        : "requirement";
  const saveDisabled =
    busy || requirementsPending || !requirementsReady || controlsNotReady ||
    invalidDate ||
    documents.uploading ||
    documents.invalid ||
    !documents.ready ||
    (!definitionDirty && !documents.dirty && !requirementChanges.length && !controlDrafts.length);
  const displayedStatus = mode === "create" ? "ACTIVE" : readOnly ? value?.status ?? form.status : form.status;

  return (
    <>
      <div className="regulationObjectPage">
        <CatalogParentHeader objectTitle={form.title || t(`regulation.nodeType.${typeKey}`)} label={t("regulation.fields.parent")} parentId={form.parentId} required={nodeType !== "GROUP"}
          parent={selectedParent ? { code: selectedParent.code, title: selectedParent.title, type: t(nodeType === "REQUIREMENT" ? "regulation.nodeType.regulation" : "regulation.nodeType.group"), status: selectedParent.status } : null} />

        <DetailTabContainer
          onTabSelect={(event) => {
            const key = event.detail.tab.getAttribute("data-tab-key") as CentralRegulationTabKey | null;
            if (key === "general" || key === "documents"
              || (key === "requirements" && nodeType === "REGULATION" && mode !== "create")
              || (key === "controls" && nodeType === "REQUIREMENT" && value?.id && mode !== "create" && assignmentPermissions.view)) {
              onActiveTabChange(key);
            }
          }}
        >
          <Tab
            text={t("regulation.tabs.general")}
            selected={activeTab === "general"}
            data-tab-key="general"
          />
          {nodeType === "REGULATION" ? (
            <Tab text={t("regulation.tabs.requirements")} selected={activeTab === "requirements"}
              disabled={mode === "create"} data-tab-key="requirements" />
          ) : null}
          {nodeType === "REQUIREMENT" ? (
            <Tab
              text={t("regulation.tabs.controls")}
              selected={activeTab === "controls"}
              disabled={mode === "create" || !value?.id || !assignmentPermissions.view}
              data-tab-key="controls"
            />
          ) : null}
          <Tab
            text={t("regulation.tabs.documents")}
            selected={activeTab === "documents"}
            data-tab-key="documents"
          />
        </DetailTabContainer>

        {error ? (
          <MessageStrip design="Negative" onClose={onErrorClose}>
            {error}
          </MessageStrip>
        ) : null}
        {validationError ? (
          <MessageStrip design="Negative" onClose={() => setValidationError(null)}>
            {validationError}
          </MessageStrip>
        ) : null}

        <div className="regulationObjectBody">
          <div
            className={
              activeTab === "general"
                ? "regulationTabPanel"
                : "regulationTabPanel regulationTabPanelHidden"
            }
          >
            <CatalogFormGrid className={nodeType === "GROUP" ? "regulationFormGrid modalTwoColumnGrid" : "regulationFormGrid"}>
              <Field label={t(nodeType === "GROUP" ? "regulation.fields.groupCode" : "regulation.fields.code")} required>
                {readOnly ? <Text className="objectPageValue">{(form.code) || "—"}</Text> : <Input
                  value={form.code}
                  readonly={mode !== "create"}
                  disabled={busy}
                  maxlength={64}
                  onInput={(event) => change("code", readValue(event))}
                />}
              </Field>
              <Field label={t("regulation.fields.name")} required>
                {readOnly ? <Text className="objectPageValue">{(form.title) || "—"}</Text> : <Input
                  value={form.title}
                  readonly={readOnly}
                  disabled={busy}
                  maxlength={255}
                  onInput={(event) => change("title", readValue(event))}
                />}
              </Field>
              <Field label={t("regulation.fields.type")}>
                {readOnly ? <Text className="objectPageValue">{(t(`regulation.nodeType.${typeKey}`)) || "—"}</Text> : <Input value={t(`regulation.nodeType.${typeKey}`)} readonly />}
              </Field>
              <Field label={t("regulation.fields.status")}>
                {mode === "create" || readOnly ? <ObjectStatus state={displayedStatus === "ACTIVE" ? "Positive" : "None"}>{t("regulation.status." + displayedStatus)}</ObjectStatus> : <Select
                  value={form.status}
                  disabled={!canChangeStatus || busy}
                  onChange={(event) =>
                    change(
                      "status",
                      readValue(event) === "INACTIVE" ? "INACTIVE" : "ACTIVE",
                    )
                  }
                >
                  <Option value="ACTIVE">{t("regulation.status.ACTIVE")}</Option>
                  <Option value="INACTIVE">{t("regulation.status.INACTIVE")}</Option>
                </Select>}
              </Field>
              <div />
              <div className="modalDateRange"><Field label={t("regulation.fields.validFrom")}>
                {readOnly ? <Text className="objectPageValue">{(formatPersianDate(form.validFrom)) || "—"}</Text> : <PersianDatePicker
                  value={form.validFrom}
                  readonly={readOnly}
                  disabled={busy}
                  accessibleName={t("regulation.fields.validFrom")}
                  invalidValueMessage={t("regulation.validation.invalidDate")}
                  onChange={(next) => change("validFrom", next)}
                  onDraftStateChange={(next) =>
                    setDateDrafts((current) => ({ ...current, validFrom: next }))
                  }
                />}
              </Field>
              <Field label={t("regulation.fields.validTo")}>
                {readOnly ? <Text className="objectPageValue">{(formatPersianDate(form.validTo)) || "—"}</Text> : <PersianDatePicker
                  value={form.validTo}
                  readonly={readOnly}
                  disabled={busy}
                  accessibleName={t("regulation.fields.validTo")}
                  invalidValueMessage={t("regulation.validation.invalidDate")}
                  onChange={(next) => change("validTo", next)}
                  onDraftStateChange={(next) =>
                    setDateDrafts((current) => ({ ...current, validTo: next }))
                  }
                />}
              </Field></div>
              <Field label={t("regulation.fields.description")} fullWidth>
                {readOnly ? <Text className="objectPageValue">{(form.description) || "—"}</Text> : <TextArea
                  rows={3}
                  value={form.description}
                  readonly={readOnly}
                  disabled={busy}
                  onInput={(event) => change("description", readValue(event))}
                />}
              </Field>
            </CatalogFormGrid>
          </div>

          {nodeType === "REGULATION" && value?.id && mode !== "create" ? (
            <div className={activeTab === "requirements" ? "regulationTabPanel" : "regulationTabPanel regulationTabPanelHidden"}>
              <RegulationRequirementsTab regulationId={value.id} regulationTitle={value.title} requirements={requirements} busy={busy}
                canImport={permissions.create && value.status !== "DELETED"} editable={!readOnly && permissions.update}
                changes={requirementChanges} onChange={setRequirementChanges}
                onPendingChange={setRequirementsPending} onReadyChange={setRequirementsReady} onDirtyChange={setRequirementsDirty} />
            </div>
          ) : null}

          <div
            className={
              activeTab === "controls"
                ? "regulationTabPanel"
                : "regulationTabPanel regulationTabPanelHidden"
            }
          >
            {nodeType === "REQUIREMENT" && value?.id && assignmentPermissions.view ? (
              <RequirementControlAssignmentsTab requirementId={value.id} edit={canSelectControls ? {
                drafts: controlDrafts, onChange: setControlDrafts,
                pickerOpen: controlPickerOpen, onPickerOpenChange: setControlPickerOpen,
                busy, active: form.status === "ACTIVE",
              } : undefined} />
            ) : null}
          </div>

          <div
            className={
              activeTab === "documents"
                ? "regulationTabPanel"
                : "regulationTabPanel regulationTabPanelHidden"
            }
          >
            <DocumentManager
              targetType={documentTargetByType[nodeType]}
              targetId={value?.id ?? null}
              readOnly={readOnly || !permissions.documentUpload}
              showActions={!readOnly && permissions.documentUpload}
              busy={busy}
              persistenceMode="PARENT_SAVE"
              aggregateError={documentError}
              onDraftStateChange={setDocuments}
              title={t("regulation.tabs.documents")}
            />
          </div>
        </div>

        <DialogFooter>
          {mode === "view" && permissions.update ? (
            <Button design="Emphasized" disabled={busy} onClick={onEdit}>
              {t("common.edit", { defaultValue: "ویرایش" })}
            </Button>
          ) : null}
          {mode !== "view" ? (
            <Button design="Emphasized" disabled={saveDisabled} onClick={() => void submit()}>
              {t("common.save", { defaultValue: "ذخیره" })}
            </Button>
          ) : null}
          <Button disabled={busy} onClick={onCancel}>
            {mode === "view"
              ? t("common.close", { defaultValue: "بستن" })
              : t("common.cancel", { defaultValue: "انصراف" })}
          </Button>
        </DialogFooter>
      </div>

    </>
  );
}
