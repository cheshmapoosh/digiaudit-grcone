import type { CentralControlObjectiveSummary } from "@/features/control-objective/domain/centralControlObjective.model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageStrip, Tag } from "@ui5/webcomponents-react";
import { CatalogActionButton } from "@/shared/components/CatalogActionButton";
import { CatalogRelationTable, type CatalogRelationColumn } from "@/shared/components/CatalogRelationTable";
import { CatalogRelationToolbar, type CatalogRelationFilter } from "@/shared/components/CatalogRelationToolbar";
import { CatalogRelationDate } from "@/shared/components/CatalogRelationDate";
import { CatalogRelationStatus } from "@/shared/components/CatalogRelationStatus";
import { resolveSubprocessScopeValidity, type ValidityRange } from "@/features/process/domain/subprocessScopeValidity";
import { HierarchyMultiSelectionDialog } from "@/shared/components/HierarchyMultiSelectionDialog";

import type { CentralSubprocessControlObjectiveScope, ControlObjectiveScopeChange, ControlObjectiveScopeDraftRow, ControlObjectiveScopeDraftState } from "../domain/controlObjectiveScope.model";
import { controlObjectiveScopeApi } from "../infra/controlObjectiveScope.api.repo";
import { useControlObjectiveScopePermissions } from "../security/controlObjectiveScopePermissions";
import { controlObjectiveScopeErrorMessage } from "../utils/controlObjectiveScopeError";


const EMPTY_SELECTION = new Set<string>();
interface Props { subprocessId: string | null; subprocessValidity: ValidityRange; readOnly: boolean; busy?: boolean; canonicalRows?: CentralSubprocessControlObjectiveScope[] | null; onDraftStateChange?: (state: ControlObjectiveScopeDraftState) => void; }

function persisted(row: CentralSubprocessControlObjectiveScope): ControlObjectiveScopeDraftRow {
  return { key: row.id, scopeId: row.id, controlObjectiveId: row.controlObjectiveId, controlObjectiveCode: row.controlObjectiveCode, controlObjectiveTitle: row.controlObjectiveTitle, objectiveClass: row.objectiveClass, status: row.status, validFrom: row.validFrom, validTo: row.validTo, version: row.version, editState: "FINAL", original: row };
}
function normalize(row: ControlObjectiveScopeDraftRow): ControlObjectiveScopeDraftRow {
  return { ...row, editState: !row.original ? "DRAFT_NEW" : row.status === row.original.status && row.validFrom === row.original.validFrom && row.validTo === row.original.validTo ? "FINAL" : "DRAFT_EDITED" };
}
function changes(rows: ControlObjectiveScopeDraftRow[]): ControlObjectiveScopeChange[] {
  return rows.flatMap((row): ControlObjectiveScopeChange[] => {
    if (row.editState === "FINAL") return [];
    if (row.editState === "DRAFT_PENDING_DELETE") return [{ operation: "DELETE", controlObjectiveId: row.controlObjectiveId, scopeId: row.scopeId, version: row.version }];
    if (!row.original || row.original.status === "DELETED") return [{ operation: "CREATE_OR_RESTORE", controlObjectiveId: row.controlObjectiveId, validFrom: row.validFrom, validTo: row.validTo }];
    const metadataChanged = row.validFrom !== row.original.validFrom || row.validTo !== row.original.validTo;
    return metadataChanged ? [{ operation: "UPDATE", controlObjectiveId: row.controlObjectiveId, scopeId: row.scopeId, version: row.version, validFrom: row.validFrom, validTo: row.validTo, requestedStatus: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE" }]
      : [{ operation: row.status === "ACTIVE" ? "ACTIVATE" : "INACTIVATE", controlObjectiveId: row.controlObjectiveId, scopeId: row.scopeId, version: row.version }];
  });
}
export default function SubprocessControlObjectiveScopesTab({ subprocessId, subprocessValidity, readOnly, busy = false, canonicalRows, onDraftStateChange }: Props) {
  const { t } = useTranslation(); const permissions = useControlObjectiveScopePermissions();
  const [rows, setRows] = useState<ControlObjectiveScopeDraftRow[]>(() => canonicalRows?.map(persisted) ?? []);
  const [options, setOptions] = useState<CentralControlObjectiveSummary[]>([]);

  const [loading, setLoading] = useState(true); const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(""); const [filter, setFilter] = useState<CatalogRelationFilter>("ALL");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pickerOpen, setPickerOpen] = useState(false);
  const generation = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const current = ++generation.current;
    if (!permissions.view) { setRows([]); setLoading(false); setLoaded(true); return; }
    setLoading(true); setLoaded(false);
    try {
      const [optionResponse, canonical, deleted] = await Promise.all([
        controlObjectiveScopeApi.options(signal), canonicalRows ? Promise.resolve(canonicalRows) : subprocessId ? controlObjectiveScopeApi.listForSubprocess(subprocessId, "ALL", "", signal) : Promise.resolve([]),
        subprocessId ? controlObjectiveScopeApi.deletedForSubprocess(subprocessId, signal) : Promise.resolve([]),
      ]);
      if (current !== generation.current) return;
      setOptions(optionResponse.controlObjectives); setRows([...canonical, ...deleted].map(persisted));
      setLoaded(true); setError(null);
    } catch (cause) { if (cause instanceof Error && cause.name === "AbortError") return; if (current === generation.current) setError(controlObjectiveScopeErrorMessage(cause, t)); }
    finally { if (current === generation.current) setLoading(false); }
  }, [subprocessId, permissions.view, t, canonicalRows]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  const { ranges, datedRows, hasDisjointDraft } = useMemo(
    () => resolveSubprocessScopeValidity(rows, options, subprocessValidity, row => row.controlObjectiveId),
    [rows, options, subprocessValidity],
  );
  const pending = useMemo(() => changes(datedRows), [datedRows]);
  const invalid = rows.some(row => row.editState !== "FINAL" && row.editState !== "DRAFT_PENDING_DELETE" && Boolean(row.validFrom && row.validTo && row.validFrom > row.validTo));
  const validityError = hasDisjointDraft ? t("process.validation.scopeSelectionNoOverlap") : null;
  const saveBlocker = !permissions.view ? null : error ?? validityError
    ?? (invalid ? t("controlObjectiveScope.validation.invalidRange")
      : pickerOpen ? t("process.validation.finishSelection")
        : !loaded ? t("process.validation.loadingTab") : null);
  useEffect(() => onDraftStateChange?.({ changes: pending, dirty: pending.length > 0 || pickerOpen, saveBlocker }),
    [pending, pickerOpen, saveBlocker, onDraftStateChange]);
  const visible = datedRows.filter(row => (row.editState !== "FINAL" || row.status !== "DELETED" && (filter === "ALL" || row.status === filter)) && (row.editState !== "FINAL" || (row.controlObjectiveCode + " " + row.controlObjectiveTitle).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  const nodes = useMemo(() => {
    const occupied = new Set(rows.filter(row => row.status !== "DELETED" && row.editState !== "DRAFT_PENDING_DELETE").map(row => row.controlObjectiveId));
    const pendingRemoval = new Set(rows.filter(row => row.editState === "DRAFT_PENDING_DELETE").map(row => row.controlObjectiveId));
    return options.map(item => {
      const available = item.status === "ACTIVE" && !occupied.has(item.id);
      const disjoint = available && !pendingRemoval.has(item.id) && !ranges.get(item.id);
      const node = { id: item.id, parentId: null, code: item.code, name: item.title,
        selectable: available && !disjoint, unavailableReason: disjoint ? t("process.validation.scopeItemNoOverlap") : undefined };
      return node;
    });
  }, [options, rows, ranges, t]);
  const confirmSelection = (ids: Set<string>) => {
    setRows(current => {
      const next = [...current];
      for (const id of ids) {
        const index = next.findIndex(row => row.controlObjectiveId === id);
        const row = next[index];
        if (row?.editState === "DRAFT_PENDING_DELETE") {
          next[index] = normalize(row);
          continue;
        }
        const range = ranges.get(id);
        if (!range) continue;
        if (row) {
          if (row.original?.status === "DELETED" && permissions.restore) next[index] = normalize({ ...row, ...range, status: "ACTIVE" });
          continue;
        }
        const item = options.find(option => option.id === id);
        if (item?.status !== "ACTIVE" || !permissions.create) continue;
        next.push({ key: `new:${item.id}`, scopeId: null, controlObjectiveId: item.id, controlObjectiveCode: item.code, controlObjectiveTitle: item.title, objectiveClass: item.objectiveClass, status: "ACTIVE", ...range, version: null, editState: "DRAFT_NEW", original: null });
      }
      return next;
    });
    setPickerOpen(false);
  };
  const affected = (status: "ACTIVE" | "INACTIVE" | "DELETED") => rows.filter(row => selected.has(row.key) && (status === "DELETED"
    ? row.editState !== "DRAFT_PENDING_DELETE" && (row.original?.status !== "DELETED" ? Boolean(row.original ? permissions.delete : permissions.create) : permissions.restore)
    : Boolean(row.original && row.original.status !== "DELETED" && permissions.lifecycle && row.editState !== "DRAFT_PENDING_DELETE" && row.status !== status)));
  const batch = (status: "ACTIVE" | "INACTIVE" | "DELETED") => {
    const keys = new Set(affected(status).map(row => row.key));
    setRows(current => current.flatMap((row): ControlObjectiveScopeDraftRow[] => {
      if (!keys.has(row.key)) return [row];
      if (status === "DELETED") return !row.original ? [] : row.original.status === "DELETED" ? [persisted(row.original)] : [{ ...row, editState: "DRAFT_PENDING_DELETE" }];
      return [normalize({ ...row, status })];
    }));
  };
  const columns: CatalogRelationColumn<ControlObjectiveScopeDraftRow>[] = [
    { key: "code", header: t("catalogRelation.code"), cell: row => row.controlObjectiveCode },
    { key: "name", header: t("catalogRelation.name"), cell: row => row.controlObjectiveTitle },
    { key: "objectiveClass", header: t("controlObjectiveScope.fields.objectiveClass"), cell: row => row.objectiveClass ? <Tag design="Set1">{t(`controlObjective.objectiveClass.${row.objectiveClass}`)}</Tag> : "—" },
    ...(["validFrom", "validTo"] as const).map(field => ({ key: field, header: t(`catalogRelation.${field}`), cell: (row: ControlObjectiveScopeDraftRow) => <CatalogRelationDate value={row[field]} /> })),
    { key: "status", header: t("catalogRelation.status"), cell: row => <CatalogRelationStatus status={row.status} draft={row.editState === "FINAL" ? null : row.editState === "DRAFT_PENDING_DELETE" ? "delete" : !row.original || row.original.status === "DELETED" ? "new" : row.status !== row.original.status ? row.status === "ACTIVE" ? "active" : "inactive" : "edit"} /> },
  ];
  if (!permissions.view) return <MessageStrip design="Information">{t("controlObjectiveScope.errors.forbidden")}</MessageStrip>;
  return <section>
    <CatalogRelationToolbar title={t("controlObjectiveScope.title")} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} editable={!readOnly} busy={busy || loading}
      canSelect={loaded && (permissions.create || permissions.restore)} onSelect={() => setPickerOpen(true)} canActivate={affected("ACTIVE").length > 0} onActivate={() => batch("ACTIVE")}
      canInactivate={affected("INACTIVE").length > 0} onInactivate={() => batch("INACTIVE")} canDelete={affected("DELETED").length > 0} onDelete={() => batch("DELETED")} />
    {error ? <MessageStrip design="Negative" hideCloseButton>{error}<CatalogActionButton onClick={() => void load()}>{t("catalogRelation.retry")}</CatalogActionButton></MessageStrip> : null}
    {validityError ? <MessageStrip design="Negative" hideCloseButton>{validityError}</MessageStrip> : null}
    {invalid ? <MessageStrip design="Negative" hideCloseButton>{t("catalogRelation.invalid")}</MessageStrip> : null}
    <CatalogRelationTable rows={visible} columns={columns} rowKey={row => row.key} accessibleName={t("controlObjectiveScope.title")} selectable={!readOnly} selectedKeys={selected} onSelectionChange={setSelected} loading={loading} busy={busy} emptyText={t("catalogRelation.empty")} />
    <HierarchyMultiSelectionDialog open={pickerOpen} title={t("catalogRelation.select")} searchAccessibleName={t("catalogRelation.search")} nodes={nodes} selectedIds={EMPTY_SELECTION} busy={busy} loading={loading} error={error}
      requireSelection confirmText={t("catalogRelation.select")} cancelText={t("common.cancel")} onConfirm={confirmSelection} onClose={() => setPickerOpen(false)} />
  </section>;
}
