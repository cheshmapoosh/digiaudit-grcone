import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageStrip } from "@ui5/webcomponents-react";
import type { CentralControlGroupSummary, CentralControlSummary } from "@/features/control/domain/centralControl.model";
import { centralControlApi } from "@/features/control/infra/centralControl.api.repo";
import { CatalogActionButton } from "@/shared/components/CatalogActionButton";
import { HierarchyMultiSelectionDialog } from "@/shared/components/HierarchyMultiSelectionDialog";
import { ReferenceRelationTable, type ReferenceRelationRow } from "@/shared/components/ReferenceRelationTable";
import { requirementControlAssignmentApi } from "../infra/requirementControlAssignment.api.repo";
import { useRequirementControlAssignmentPermissions } from "../security/requirementControlAssignmentPermissions";

interface EditState {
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

export default function RequirementControlAssignmentsTab({ requirementId, edit }: { requirementId: string; edit?: EditState }) {
  const { t } = useTranslation();
  const permissions = useRequirementControlAssignmentPermissions();
  const load = useCallback(async (signal: AbortSignal) => (await requirementControlAssignmentApi.forRequirement(requirementId, signal)).map(row => ({
    id: row.controlId, code: row.controlCode, title: row.controlTitle,
    endpointStatus: row.controlStatus, endpointValidFrom: row.controlValidFrom, endpointValidTo: row.controlValidTo,
    status: row.status, validFrom: row.validFrom, validTo: row.validTo,
  })), [requirementId]);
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
      requirementControlAssignmentApi.forRequirement(requirementId, signal),
    ]).then(([controls, groups, rows]) => {
      if (signal.aborted) return;
      setOptions({ controls, groups, occupiedIds: new Set(rows.filter(row => row.status === "ACTIVE").map(row => row.controlId)) });
    }).catch(() => {
      if (!signal.aborted) setLoadError(true);
    });
    return () => controller.abort();
  }, [open, requirementId]);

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
  if (!permissions.view) return null;
  return <>
    {edit && !edit.active && edit.drafts.length > 0 ? <MessageStrip design="Negative" hideCloseButton>
      {t("requirementControlAssignment.inverse.inactive")}
    </MessageStrip> : null}
    <ReferenceRelationTable load={load} titleKey="requirementControlAssignment.inverse.title" projectRows={projectRows}
      selectionAction={edit ? (
        <CatalogActionButton design="Emphasized" disabled={edit.busy || (!edit.active && !edit.drafts.length)}
          onClick={() => {
            setOptions(null);
            setLoadError(false);
            edit.onPickerOpenChange(true);
          }}>
          {t("requirementControlAssignment.inverse.select")}
        </CatalogActionButton>
      ) : undefined} />
    {edit && open ? <HierarchyMultiSelectionDialog
      open title={t("requirementControlAssignment.inverse.select")}
      searchAccessibleName={t("requirementControlAssignment.selection.search")}
      nodes={nodes} selectedIds={selectedIds} busy={edit.busy}
      loading={!options && !loadError} error={loadError ? t("requirementControlAssignment.errors.generic") : null}
      confirmDisabled={!options} confirmText={t("common.confirm")} cancelText={t("common.cancel")}
      onClose={() => edit.onPickerOpenChange(false)}
      onConfirm={ids => {
        edit.onChange(availableControls.filter(control => ids.has(control.id)));
        edit.onPickerOpenChange(false);
      }}
    /> : null}
  </>;
}
