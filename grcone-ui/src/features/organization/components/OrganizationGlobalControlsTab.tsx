import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageStrip } from "@ui5/webcomponents-react";
import { globalControlApi } from "@/features/global-control/infra/global-control.api.repo";
import { CatalogActionButton } from "@/shared/components/CatalogActionButton";
import { CatalogRelationStatus } from "@/shared/components/CatalogRelationStatus";
import { CatalogRelationTable, type CatalogRelationColumn } from "@/shared/components/CatalogRelationTable";
import { CatalogRelationToolbar, type CatalogRelationFilter } from "@/shared/components/CatalogRelationToolbar";
import { HierarchyMultiSelectionDialog } from "@/shared/components/HierarchyMultiSelectionDialog";
import type { OrganizationGlobalControl } from "../domain/organization.model";

interface Props {
    assigned: OrganizationGlobalControl[];
    draft: OrganizationGlobalControl[] | null;
    editable: boolean;
    busy: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onChange: (draft: OrganizationGlobalControl[] | null) => void;
}

export default function OrganizationGlobalControlsTab({ assigned, draft, editable, busy, open, onOpenChange, onChange }: Props) {
    const { t } = useTranslation();
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState<CatalogRelationFilter>("ALL");
    const [catalog, setCatalog] = useState<OrganizationGlobalControl[] | null>(null);
    const [loadError, setLoadError] = useState(false);
    const rows = draft ?? assigned;

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        void globalControlApi.listControls().then(
            (controls) => { if (!cancelled) setCatalog(controls); },
            () => { if (!cancelled) setLoadError(true); },
        );
        return () => { cancelled = true; };
    }, [open]);

    const selectedIds = useMemo(() => new Set(rows.map(({ id }) => id)), [rows]);
    const options = useMemo(() => {
        const byId = new Map([...assigned, ...rows].map((row) => [row.id, row]));
        for (const control of catalog ?? []) {
            if (control.status === "ACTIVE" || byId.has(control.id)) byId.set(control.id, control);
        }
        return [...byId.values()];
    }, [assigned, rows, catalog]);
    const nodes = useMemo(() => options.map(({ id, code, name }) => ({
        id, code, name, parentId: null, selectable: true,
    })), [options]);

    const showPicker = () => {
        setCatalog(null);
        setLoadError(false);
        onOpenChange(true);
    };
    const confirm = (ids: Set<string>) => {
        const unchanged = ids.size === assigned.length && assigned.every((row) => ids.has(row.id));
        onChange(unchanged ? null : options.filter(({ id }) => ids.has(id)));
        onOpenChange(false);
    };
    const query = search.trim().toLocaleLowerCase();
    const visible = rows.filter(({ code, name, status }) =>
        (filter === "ALL" || filter === status) && `${code} ${name}`.toLocaleLowerCase().includes(query));
    const columns: CatalogRelationColumn<OrganizationGlobalControl>[] = [
        { key: "code", header: t("organization.fields.code"), cell: (row) => row.code },
        { key: "name", header: t("organization.fields.name"), cell: (row) => row.name },
        { key: "status", header: t("organization.fields.status"), cell: (row) => <CatalogRelationStatus status={row.status} /> },
    ];

    return <section>
        <CatalogRelationToolbar search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} busy={busy}
            selectionAction={editable ? <CatalogActionButton design="Emphasized" disabled={busy} onClick={showPicker}>
                {t("organization.globalControls.select")}
            </CatalogActionButton> : null} />
        {draft ? <MessageStrip design="Information" hideCloseButton>{t("organization.globalControls.pending")}</MessageStrip> : null}
        <CatalogRelationTable rows={visible} columns={columns} rowKey={(row) => row.id}
            accessibleName={t("organization.tabs.globalControls")} busy={busy} emptyText={rows.length ? undefined : t("organization.globalControls.empty")} />
        <HierarchyMultiSelectionDialog open={open} title={t("organization.globalControls.selectTitle")}
            searchAccessibleName={t("organization.list.search")} nodes={nodes} selectedIds={selectedIds}
            busy={busy} loading={catalog === null && !loadError} error={loadError ? t("organization.globalControls.loadError") : null}
            confirmText={t("catalogRelation.select")} cancelText={t("common.cancel")}
            onConfirm={confirm} onClose={() => onOpenChange(false)} />
    </section>;
}
