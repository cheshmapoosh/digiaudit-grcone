import { useCallback } from "react";
import ControlCatalogAssignmentsTab, { type ControlCatalogAssignmentEditor } from "@/features/control/components/ControlCatalogAssignmentsTab";
import type { ControlControlObjectiveAssignment } from "../domain/controlControlObjectiveAssignment.model";
import { controlControlObjectiveAssignmentApi } from "../infra/controlControlObjectiveAssignment.api.repo";

export default function ControlObjectiveControlsTab({ controlObjectiveId, canonicalRows, edit }: {
  controlObjectiveId: string;
  canonicalRows?: ControlControlObjectiveAssignment[];
  edit?: ControlCatalogAssignmentEditor;
}) {
  const load = useCallback(async (signal: AbortSignal) => {
    const rows = canonicalRows ?? await controlControlObjectiveAssignmentApi.forControlObjective(controlObjectiveId, signal);
    return rows.map(row => ({
      id: row.controlId, code: row.controlCode, title: row.controlTitle,
      endpointStatus: row.controlStatus, endpointValidFrom: row.controlValidFrom, endpointValidTo: row.controlValidTo,
      status: row.status, validFrom: row.validFrom, validTo: row.validTo,
    }));
  }, [canonicalRows, controlObjectiveId]);

  return <ControlCatalogAssignmentsTab load={load} edit={edit} compact
    titleKey="controlObjective.tabs.controls" pickerTitleKey="controlObjective.controlSelection.title"
    searchKey="controlObjective.controlSelection.search" inactiveKey="controlObjective.controlSelection.inactive"
    pickerErrorKey="centralAssignment.errors.generic" />;
}
