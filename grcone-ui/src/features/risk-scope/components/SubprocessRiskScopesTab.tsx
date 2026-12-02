import type { CentralRiskCategorySummary, CentralRiskTemplateSummary } from "@/features/risk/domain/centralRisk.model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageStrip, Tag } from "@ui5/webcomponents-react";
import { CatalogActionButton } from "@/shared/components/CatalogActionButton";
import { CatalogRelationTable, type CatalogRelationColumn } from "@/shared/components/CatalogRelationTable";
import { CatalogRelationToolbar, type CatalogRelationFilter } from "@/shared/components/CatalogRelationToolbar";
import { CatalogRelationDate } from "@/shared/components/CatalogRelationDate";
import { CatalogRelationStatus } from "@/shared/components/CatalogRelationStatus";
import { resolveSubprocessScopeValidity, type ValidityRange } from "@/features/process/domain/subprocessScopeValidity";
import { HierarchyMultiSelectionDialog, type HierarchySelectionNode } from "@/shared/components/HierarchyMultiSelectionDialog";

import type { CentralSubprocessRiskScope, RiskScopeChange, RiskScopeDraftRow, RiskScopeDraftState } from "../domain/riskScope.model";
import { riskScopeApi } from "../infra/riskScope.api.repo";
import { useRiskScopePermissions } from "../security/riskScopePermissions";
import { riskScopeErrorMessage } from "../utils/riskScopeError";


const EMPTY_SELECTION = new Set<string>();
interface Props { subprocessId: string | null; subprocessValidity: ValidityRange; readOnly: boolean; busy?: boolean; canonicalRows?: CentralSubprocessRiskScope[] | null; onDraftStateChange?: (state: RiskScopeDraftState) => void; }

function persisted(row: CentralSubprocessRiskScope): RiskScopeDraftRow {
  return { key: row.id, scopeId: row.id, riskTemplateId: row.riskTemplateId, riskTemplateCode: row.riskTemplateCode, riskTemplateTitle: row.riskTemplateTitle, riskCategoryId: row.riskCategoryId, riskType: row.riskType, status: row.status, validFrom: row.validFrom, validTo: row.validTo, version: row.version, editState: "FINAL", original: row };
}
function normalize(row: RiskScopeDraftRow): RiskScopeDraftRow {
  return { ...row, editState: !row.original ? "DRAFT_NEW" : row.status === row.original.status && row.validFrom === row.original.validFrom && row.validTo === row.original.validTo ? "FINAL" : "DRAFT_EDITED" };
}
function changes(rows: RiskScopeDraftRow[]): RiskScopeChange[] {
  return rows.flatMap((row): RiskScopeChange[] => {
    if (row.editState === "FINAL") return [];
    if (row.editState === "DRAFT_PENDING_DELETE") return [{ operation: "DELETE", riskTemplateId: row.riskTemplateId, scopeId: row.scopeId, version: row.version }];
    if (!row.original || row.original.status === "DELETED") return [{ operation: "CREATE_OR_RESTORE", riskTemplateId: row.riskTemplateId, validFrom: row.validFrom, validTo: row.validTo }];
    const metadataChanged = row.validFrom !== row.original.validFrom || row.validTo !== row.original.validTo;
    return metadataChanged ? [{ operation: "UPDATE", riskTemplateId: row.riskTemplateId, scopeId: row.scopeId, version: row.version, validFrom: row.validFrom, validTo: row.validTo, requestedStatus: row.status === "ACTIVE" ? "ACTIVE" : "INACTIVE" }]
      : [{ operation: row.status === "ACTIVE" ? "ACTIVATE" : "INACTIVATE", riskTemplateId: row.riskTemplateId, scopeId: row.scopeId, version: row.version }];
  });
}
export default function SubprocessRiskScopesTab({ subprocessId, subprocessValidity, readOnly, busy = false, canonicalRows, onDraftStateChange }: Props) {
  const { t } = useTranslation(); const permissions = useRiskScopePermissions();
  const [rows, setRows] = useState<RiskScopeDraftRow[]>(() => canonicalRows?.map(persisted) ?? []);
  const [options, setOptions] = useState<CentralRiskTemplateSummary[]>([]);
  const [categories, setCategories] = useState<CentralRiskCategorySummary[]>([]);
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
        riskScopeApi.options(signal), canonicalRows ? Promise.resolve(canonicalRows) : subprocessId ? riskScopeApi.listForSubprocess(subprocessId, "ALL", "", signal) : Promise.resolve([]),
        subprocessId ? riskScopeApi.deletedForSubprocess(subprocessId, signal) : Promise.resolve([]),
      ]);
      if (current !== generation.current) return;
      setOptions(optionResponse.riskTemplates); setCategories(optionResponse.riskCategories); setRows([...canonical, ...deleted].map(persisted));
      setLoaded(true); setError(null);
    } catch (cause) { if (cause instanceof Error && cause.name === "AbortError") return; if (current === generation.current) setError(riskScopeErrorMessage(cause, t)); }
    finally { if (current === generation.current) setLoading(false); }
  }, [subprocessId, permissions.view, t, canonicalRows]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  const { ranges, datedRows, hasDisjointDraft } = useMemo(
    () => resolveSubprocessScopeValidity(rows, options, subprocessValidity, row => row.riskTemplateId),
    [rows, options, subprocessValidity],
  );
  const pending = useMemo(() => changes(datedRows), [datedRows]);
  const invalid = rows.some(row => row.editState !== "FINAL" && row.editState !== "DRAFT_PENDING_DELETE" && Boolean(row.validFrom && row.validTo && row.validFrom > row.validTo));
  const validityError = hasDisjointDraft ? t("process.validation.scopeSelectionNoOverlap") : null;
  const saveBlocker = !permissions.view ? null : error ?? validityError
    ?? (invalid ? t("riskScope.validation.invalidRange")
      : pickerOpen ? t("process.validation.finishSelection")
        : !loaded ? t("process.validation.loadingTab") : null);
  useEffect(() => onDraftStateChange?.({ changes: pending, dirty: pending.length > 0 || pickerOpen, saveBlocker }),
    [pending, pickerOpen, saveBlocker, onDraftStateChange]);
  const visible = datedRows.filter(row => (row.editState !== "FINAL" || row.status !== "DELETED" && (filter === "ALL" || row.status === filter)) && (row.editState !== "FINAL" || (row.riskTemplateCode + " " + row.riskTemplateTitle).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  const nodes = useMemo(() => {
    const occupied = new Set(rows.filter(row => row.status !== "DELETED" && row.editState !== "DRAFT_PENDING_DELETE").map(row => row.riskTemplateId));
    const pendingRemoval = new Set(rows.filter(row => row.editState === "DRAFT_PENDING_DELETE").map(row => row.riskTemplateId));
    const nodes: HierarchySelectionNode[] = categories.map(item => ({ id: `category:${item.id}`, parentId: item.parentCategoryId ? `category:${item.parentCategoryId}` : null, code: item.code, name: item.title, selectable: false }));
    options.forEach(item => {
      const available = item.status === "ACTIVE" && !occupied.has(item.id);
      const disjoint = available && !pendingRemoval.has(item.id) && !ranges.get(item.id);
      const node = { id: item.id, parentId: `category:${item.riskCategoryId}`, code: item.code, name: item.title,
        selectable: available && !disjoint, unavailableReason: disjoint ? t("process.validation.scopeItemNoOverlap") : undefined };
      nodes.push(node);
    });
    return nodes;
  }, [options, rows, ranges, t, categories]);
  const confirmSelection = (ids: Set<string>) => {
    setRows(current => {
      const next = [...current];
      for (const id of ids) {
        const index = next.findIndex(row => row.riskTemplateId === id);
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
        next.push({ key: `new:${item.id}`, scopeId: null, riskTemplateId: item.id, riskTemplateCode: item.code, riskTemplateTitle: item.title, riskCategoryId: item.riskCategoryId, riskType: item.riskType, status: "ACTIVE", ...range, version: null, editState: "DRAFT_NEW", original: null });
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
    setRows(current => current.flatMap((row): RiskScopeDraftRow[] => {
      if (!keys.has(row.key)) return [row];
      if (status === "DELETED") return !row.original ? [] : row.original.status === "DELETED" ? [persisted(row.original)] : [{ ...row, editState: "DRAFT_PENDING_DELETE" }];
      return [normalize({ ...row, status })];
    }));
  };
  const columns: CatalogRelationColumn<RiskScopeDraftRow>[] = [
    { key: "code", header: t("catalogRelation.code"), cell: row => row.riskTemplateCode },
    { key: "name", header: t("catalogRelation.name"), cell: row => row.riskTemplateTitle },
    { key: "riskType", header: t("riskScope.fields.riskType"), cell: row => <Tag design="Set1">{t(`risk.riskType.${row.riskType}`)}</Tag> },
    ...(["validFrom", "validTo"] as const).map(field => ({ key: field, header: t(`catalogRelation.${field}`), cell: (row: RiskScopeDraftRow) => <CatalogRelationDate value={row[field]} /> })),
    { key: "status", header: t("catalogRelation.status"), cell: row => <CatalogRelationStatus status={row.status} draft={row.editState === "FINAL" ? null : row.editState === "DRAFT_PENDING_DELETE" ? "delete" : !row.original || row.original.status === "DELETED" ? "new" : row.status !== row.original.status ? row.status === "ACTIVE" ? "active" : "inactive" : "edit"} /> },
  ];
  if (!permissions.view) return <MessageStrip design="Information">{t("riskScope.errors.forbidden")}</MessageStrip>;
  return <section>
    <CatalogRelationToolbar title={t("riskScope.title")} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} editable={!readOnly} busy={busy || loading}
      canSelect={loaded && (permissions.create || permissions.restore)} onSelect={() => setPickerOpen(true)} canActivate={affected("ACTIVE").length > 0} onActivate={() => batch("ACTIVE")}
      canInactivate={affected("INACTIVE").length > 0} onInactivate={() => batch("INACTIVE")} canDelete={affected("DELETED").length > 0} onDelete={() => batch("DELETED")} />
    {error ? <MessageStrip design="Negative" hideCloseButton>{error}<CatalogActionButton onClick={() => void load()}>{t("catalogRelation.retry")}</CatalogActionButton></MessageStrip> : null}
    {validityError ? <MessageStrip design="Negative" hideCloseButton>{validityError}</MessageStrip> : null}
    {invalid ? <MessageStrip design="Negative" hideCloseButton>{t("catalogRelation.invalid")}</MessageStrip> : null}
    <CatalogRelationTable rows={visible} columns={columns} rowKey={row => row.key} accessibleName={t("riskScope.title")} selectable={!readOnly} selectedKeys={selected} onSelectionChange={setSelected} loading={loading} busy={busy} emptyText={t("catalogRelation.empty")} />
    <HierarchyMultiSelectionDialog open={pickerOpen} title={t("catalogRelation.select")} searchAccessibleName={t("catalogRelation.search")} nodes={nodes} selectedIds={EMPTY_SELECTION} busy={busy} loading={loading} error={error}
      requireSelection confirmText={t("catalogRelation.select")} cancelText={t("common.cancel")} onConfirm={confirmSelection} onClose={() => setPickerOpen(false)} />
  </section>;
}
