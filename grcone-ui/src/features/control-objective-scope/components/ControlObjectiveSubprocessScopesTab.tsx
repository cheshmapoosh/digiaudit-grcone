import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageStrip } from "@ui5/webcomponents-react";
import type { ProcessNode } from "@/features/process/domain/process.model";
import { intersectValidity, type ValidityRange } from "@/features/process/domain/subprocessScopeValidity";
import { createProcessRepo } from "@/features/process/infra/process.factory";
import { CatalogActionButton } from "@/shared/components/CatalogActionButton";
import { CatalogRelationTable, type CatalogRelationColumn } from "@/shared/components/CatalogRelationTable";
import { CatalogRelationToolbar, type CatalogRelationFilter } from "@/shared/components/CatalogRelationToolbar";
import { CatalogRelationStatus } from "@/shared/components/CatalogRelationStatus";
import { HierarchyMultiSelectionDialog } from "@/shared/components/HierarchyMultiSelectionDialog";
import { formatPersianDate } from "@/shared/utils/date.utils";
import type { CentralSubprocessControlObjectiveScope } from "../domain/controlObjectiveScope.model";
import { controlObjectiveScopeApi } from "../infra/controlObjectiveScope.api.repo";
import { useControlObjectiveScopePermissions } from "../security/controlObjectiveScopePermissions";
import { controlObjectiveScopeErrorMessage } from "../utils/controlObjectiveScopeError";

const processes = createProcessRepo();

interface SubprocessEditor {
  drafts: ProcessNode[];
  validity: ValidityRange;
  active: boolean;
  editable: boolean;
  pickerOpen: boolean;
  validationError: string | null;
  onDraftsChange: (rows: ProcessNode[]) => void;
  onPickerOpenChange: (open: boolean) => void;
}

interface SubprocessRow extends ValidityRange {
  id: string;
  code: string;
  title: string;
  status: CentralSubprocessControlObjectiveScope["status"];
  draft?: boolean;
}

export default function ControlObjectiveSubprocessScopesTab({ controlObjectiveId, canonicalRows, busy, editor }: {
  controlObjectiveId?: string;
  canonicalRows?: CentralSubprocessControlObjectiveScope[];
  busy: boolean;
  editor?: SubprocessEditor;
}) {
  const { t } = useTranslation();
  const permissions = useControlObjectiveScopePermissions();
  const [rows, setRows] = useState(canonicalRows ?? []);
  const [loading, setLoading] = useState(Boolean(controlObjectiveId && !canonicalRows));
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CatalogRelationFilter>("ALL");
  const [options, setOptions] = useState<ProcessNode[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [selected, setSelected] = useState(new Set<string>());
  const drafts = editor?.drafts;
  const pickerOpen = editor?.pickerOpen ?? false;
  const editable = editor?.editable ?? false;
  const creating = !controlObjectiveId;

  useEffect(() => {
    if (!controlObjectiveId || !permissions.view) return;
    const controller = new AbortController();
    const { signal } = controller;
    const request = canonicalRows ? Promise.resolve(canonicalRows)
      : controlObjectiveScopeApi.listForControlObjective(controlObjectiveId, "ALL", "", signal);
    void request.then(next => {
      if (!signal.aborted) { setRows(next); setError(null); }
    }).catch(cause => {
      if (!signal.aborted) setError(controlObjectiveScopeErrorMessage(cause, t));
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [controlObjectiveId, canonicalRows, permissions.view, t]);

  useEffect(() => {
    if (!pickerOpen || !editable) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      processes.list(signal),
      controlObjectiveId ? controlObjectiveScopeApi.listForControlObjective(controlObjectiveId, "ALL", "", signal) : [],
    ]).then(([nextOptions, savedRows]) => {
      if (signal.aborted) return;
      setOptions(nextOptions);
      setRows(savedRows);
      setError(null);
    }).catch(cause => {
      if (!signal.aborted) setPickerError(controlObjectiveScopeErrorMessage(cause, t));
    }).finally(() => {
      if (!signal.aborted) setPickerLoading(false);
    });
    return () => controller.abort();
  }, [controlObjectiveId, editable, pickerOpen, t]);

  const occupied = new Set(rows.filter(row => row.status !== "DELETED").map(row => row.subprocessId));
  const selectedIds = useMemo(() => new Set(drafts?.map(row => row.id)), [drafts]);
  const eligible = options.filter(row => row.nodeType === "SUBPROCESS" && row.status === "ACTIVE" && !occupied.has(row.id));
  const ranges = new Map(eligible.map(row => [row.id, editor ? intersectValidity(editor.validity, row) : null]));
  const nodes = [...options.filter(row => row.nodeType === "PROCESS"), ...eligible].map(row => {
    const disjoint = row.nodeType === "SUBPROCESS" && !ranges.get(row.id);
    return { id: row.id, parentId: row.parentId, code: row.code, name: row.title,
      selectable: row.nodeType === "SUBPROCESS" && !disjoint,
      unavailableReason: disjoint ? t("controlObjective.subprocessScope.noOverlap") : undefined };
  });

  const tableRows: SubprocessRow[] = rows.filter(row => row.status !== "DELETED").map(row => ({
    id: row.subprocessId, code: row.subprocessCode, title: row.subprocessTitle, status: row.status,
    validFrom: row.validFrom, validTo: row.validTo,
  }));
  for (const draft of drafts ?? []) {
    if (occupied.has(draft.id)) continue;
    const range = editor && intersectValidity(editor.validity, draft);
    tableRows.push({ id: draft.id, code: draft.code, title: draft.title, status: "ACTIVE", draft: true,
      validFrom: range?.validFrom ?? null, validTo: range?.validTo ?? null });
  }
  const needle = search.trim().toLocaleLowerCase();
  const visible = tableRows.filter(row => (filter === "ALL" || row.status === filter)
    && `${row.code} ${row.title}`.toLocaleLowerCase().includes(needle));
  const columns: CatalogRelationColumn<SubprocessRow>[] = [
    { key: "code", header: t("catalogRelation.code"), cell: row => row.code },
    { key: "name", header: t("catalogRelation.name"), cell: row => row.title },
    { key: "status", header: t("catalogRelation.status"), cell: row => <CatalogRelationStatus status={row.status} draft={row.draft ? "new" : null} /> },
    { key: "validFrom", header: t("catalogRelation.validFrom"), cell: row => formatPersianDate(row.validFrom) },
    { key: "validTo", header: t("catalogRelation.validTo"), cell: row => formatPersianDate(row.validTo) },
  ];
  const validationError = editor?.validationError;
  const inactive = editable && !editor?.active;
  const title = t("controlObjective.tabs.subprocesses");

  if (!permissions.view) return <MessageStrip design="Information">{t("controlObjectiveScope.errors.forbidden")}</MessageStrip>;
  return <section>
    <CatalogRelationToolbar title={title} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} busy={busy || loading}
      selectionAction={editor?.editable ? <>
        <CatalogActionButton design="Emphasized" disabled={busy || loading || (inactive && !editor.drafts.length)} onClick={() => {
          setOptions([]);
          setPickerError(null);
          setPickerLoading(true);
          editor.onPickerOpenChange(true);
        }}>{t("catalogRelation.select")}</CatalogActionButton>
        {creating ? <CatalogActionButton design="Negative" disabled={busy || !selected.size} onClick={() => {
          editor.onDraftsChange(editor.drafts.filter(row => !selected.has(row.id)));
          setSelected(new Set());
        }}>{t("catalogRelation.delete")}</CatalogActionButton> : null}
      </> : undefined} />
    {error ? <MessageStrip design="Negative" hideCloseButton>{error}</MessageStrip> : null}
    {validationError || inactive ? <MessageStrip design={validationError ? "Negative" : "Information"} hideCloseButton>
      {validationError ?? t("controlObjectiveScope.errors.endpointInactive")}
    </MessageStrip> : null}
    <CatalogRelationTable rows={visible} columns={columns} rowKey={row => row.id} accessibleName={title}
      selectable={creating && editable} selectedKeys={selected} onSelectionChange={setSelected} busy={busy}
      loading={loading} emptyText={t("catalogRelation.empty")} />
    {editor?.editable && pickerOpen ? <HierarchyMultiSelectionDialog open title={t("controlObjective.subprocessSelection")}
      searchAccessibleName={t("catalogRelation.search")} nodes={nodes} selectedIds={selectedIds}
      busy={busy} loading={pickerLoading} error={pickerError} confirmDisabled={Boolean(pickerError)}
      confirmText={t("catalogRelation.select")} cancelText={t("common.cancel")}
      onConfirm={ids => {
        editor.onDraftsChange(eligible.filter(row => ids.has(row.id) && ranges.get(row.id)));
        setSelected(new Set());
        editor.onPickerOpenChange(false);
      }} onClose={() => editor.onPickerOpenChange(false)} /> : null}
  </section>;
}
