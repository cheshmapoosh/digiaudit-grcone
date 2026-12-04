import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageStrip } from "@ui5/webcomponents-react";
import { CatalogActionButton } from "@/shared/components/CatalogActionButton";
import { HierarchyMultiSelectionDialog } from "@/shared/components/HierarchyMultiSelectionDialog";
import { ReferenceRelationTable, type ReferenceRelationRow } from "@/shared/components/ReferenceRelationTable";
import type { CentralControlGroupSummary, CentralControlSummary } from "../domain/centralControl.model";
import { centralControlApi } from "../infra/centralControl.api.repo";

export interface ControlCatalogAssignmentEditor {
  drafts: CentralControlSummary[];
  onChange: (drafts: CentralControlSummary[]) => void;
  pickerOpen: boolean;
  onPickerOpenChange: (open: boolean) => void;
  busy: boolean;
  active: boolean;
}

interface PickerOptions {
  controls: CentralControlSummary[];
  groups: CentralControlGroupSummary[];
  occupiedIds: Set<string>;
}

interface Props {
  load: (signal: AbortSignal) => Promise<ReferenceRelationRow[]>;
  titleKey: string;
  pickerTitleKey: string;
  searchKey: string;
  inactiveKey: string;
  pickerErrorKey: string;
  edit?: ControlCatalogAssignmentEditor;
  compact?: boolean;
}

export default function ControlCatalogAssignmentsTab({ load, titleKey, pickerTitleKey, searchKey, inactiveKey, pickerErrorKey, edit, compact }: Props) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<PickerOptions | null>(null);
  const [loadError, setLoadError] = useState(false);
  const open = edit?.pickerOpen ?? false;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      centralControlApi.list(signal),
      centralControlApi.listGroups(signal),
      load(signal),
    ]).then(([controls, groups, rows]) => {
      if (signal.aborted) return;
      setOptions({ controls, groups, occupiedIds: new Set(rows.filter(row => row.status === "ACTIVE").map(row => row.id)) });
    }).catch(() => {
      if (!signal.aborted) setLoadError(true);
    });
    return () => controller.abort();
  }, [open, load]);

  const drafts = edit?.drafts;
  const selectedIds = useMemo(() => new Set(drafts?.map(control => control.id)), [drafts]);
  const availableControls = useMemo(() => options?.controls.filter(control =>
    control.status === "ACTIVE" && !options.occupiedIds.has(control.id)) ?? [], [options]);
  const nodes = useMemo(() => [
    ...(options?.groups.map(group => ({
      id: `group:${group.id}`, parentId: group.parentGroupId ? `group:${group.parentGroupId}` : null,
      code: group.code, name: group.title, selectable: false,
    })) ?? []),
    ...availableControls.map(control => ({
      id: control.id, parentId: control.controlGroupId ? `group:${control.controlGroupId}` : null,
      code: control.code, name: control.title, selectable: true,
    })),
  ], [availableControls, options]);
  const projectRows = (rows: ReferenceRelationRow[]) => {
    if (!drafts?.length) return rows;
    const projected = new Map(rows.map(row => [row.id, row]));
    for (const control of drafts) {
      const saved = projected.get(control.id);
      projected.set(control.id, {
        id: control.id, code: control.code, title: control.title,
        endpointStatus: control.status, endpointValidFrom: control.validFrom, endpointValidTo: control.validTo,
        status: "ACTIVE", validFrom: saved?.validFrom ?? null, validTo: saved?.validTo ?? null, draft: true,
      });
    }
    return Array.from(projected.values());
  };

  return <>
    {edit && !edit.active && edit.drafts.length > 0 ? <MessageStrip design="Negative" hideCloseButton>
      {t(inactiveKey)}
    </MessageStrip> : null}
    <ReferenceRelationTable load={load} titleKey={titleKey} projectRows={projectRows} showEndpointDetails={!compact}
      selectionAction={edit ? (
        <CatalogActionButton design="Emphasized" disabled={edit.busy || (!edit.active && !edit.drafts.length)}
          onClick={() => {
            setOptions(null);
            setLoadError(false);
            edit.onPickerOpenChange(true);
          }}>
          {t("catalogRelation.select")}
        </CatalogActionButton>
      ) : undefined} />
    {edit && open ? <HierarchyMultiSelectionDialog
      open title={t(pickerTitleKey)} searchAccessibleName={t(searchKey)}
      nodes={nodes} selectedIds={selectedIds} busy={edit.busy}
      loading={!options && !loadError} error={loadError ? t(pickerErrorKey) : null}
      confirmDisabled={!options} confirmText={t("common.confirm")} cancelText={t("common.cancel")}
      onClose={() => edit.onPickerOpenChange(false)}
      onConfirm={ids => {
        edit.onChange(availableControls.filter(control => ids.has(control.id)));
        edit.onPickerOpenChange(false);
      }}
    /> : null}
  </>;
}
