import { useEffect, useState } from "react";
import { ListItemStandard, SelectDialog } from "@ui5/webcomponents-react";
import { useTranslation } from "react-i18next";
import type { ProcessNode } from "@/features/process/domain/process.model";
import { createProcessRepo } from "@/features/process/infra/process.factory";
import { CatalogActionButton } from "@/shared/components/CatalogActionButton";
import { CatalogRelationTable, type CatalogRelationColumn } from "@/shared/components/CatalogRelationTable";

const processes = createProcessRepo();

interface Props {
  selection: ProcessNode | null;
  editable: boolean;
  busy: boolean;
  pickerOpen: boolean;
  onChange: (selection: ProcessNode | null) => void;
  onPickerOpenChange: (open: boolean) => void;
}

export default function InitialControlSubprocessTab({ selection, editable, busy, pickerOpen, onChange, onPickerOpenChange }: Props) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<ProcessNode[] | null>(null);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!pickerOpen || !editable) return;
    const controller = new AbortController();
    const { signal } = controller;
    void processes.list(signal).then(
      rows => { if (!signal.aborted) setOptions(rows.filter(row => row.nodeType === "SUBPROCESS" && row.status === "ACTIVE")); },
      () => { if (!signal.aborted) setError(true); },
    );
    return () => controller.abort();
  }, [pickerOpen, editable]);

  const openPicker = () => {
    setOptions(null);
    setError(false);
    setSearch("");
    onPickerOpenChange(true);
  };
  const query = search.trim().toLocaleLowerCase();
  const choices = options?.filter(row => `${row.code} ${row.title}`.toLocaleLowerCase().includes(query)) ?? [];
  const columns: CatalogRelationColumn<ProcessNode>[] = [
    { key: "code", header: t("catalogRelation.code"), cell: row => row.code },
    { key: "name", header: t("catalogRelation.name"), cell: row => row.title },
  ];

  return <section>
    {editable ? <div className="catalogRelationToolbar">
      <CatalogActionButton design="Emphasized" disabled={busy} onClick={openPicker}>{t("control.subprocess.select")}</CatalogActionButton>
      {selection ? <CatalogActionButton disabled={busy} onClick={() => onChange(null)}>{t("common.clearSelection")}</CatalogActionButton> : null}
    </div> : null}
    <CatalogRelationTable rows={selection ? [selection] : []} columns={columns} rowKey={row => row.id}
      accessibleName={t("control.tabs.subprocesses")} busy={busy} emptyText={t("control.subprocess.empty")} />
    {pickerOpen && editable ? <SelectDialog open headerText={t("control.subprocess.select")} selectionMode="Single"
      listProps={{ loading: options === null && !error, noDataText: error ? t("control.subprocess.loadError")
        : options?.length === 0 ? t("control.subprocess.noActive") : t("common.noData") }}
      onSearchInput={event => setSearch(event.detail.value)} onSearchReset={() => setSearch("")}
      onConfirm={event => {
        const selected = choices.find(row => row.id === event.detail.selectedItems[0]?.dataset.subprocessId);
        if (selected) onChange(selected);
      }} onClose={() => onPickerOpenChange(false)}>
      {choices.map(row => <ListItemStandard key={row.id} data-subprocess-id={row.id}
        description={row.code} selected={row.id === selection?.id}>{row.title}</ListItemStandard>)}
    </SelectDialog> : null}
  </section>;
}
