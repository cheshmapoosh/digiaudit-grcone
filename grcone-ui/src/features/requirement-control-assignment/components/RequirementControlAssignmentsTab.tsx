import { useCallback } from "react";
import ControlCatalogAssignmentsTab, { type ControlCatalogAssignmentEditor } from "@/features/control/components/ControlCatalogAssignmentsTab";
import { requirementControlAssignmentApi } from "../infra/requirementControlAssignment.api.repo";
import { useRequirementControlAssignmentPermissions } from "../security/requirementControlAssignmentPermissions";

export default function RequirementControlAssignmentsTab({ requirementId, edit }: {
  requirementId: string;
  edit?: ControlCatalogAssignmentEditor;
}) {
  const permissions = useRequirementControlAssignmentPermissions();
  const load = useCallback(async (signal: AbortSignal) => (await requirementControlAssignmentApi.forRequirement(requirementId, signal)).map(row => ({
    id: row.controlId, code: row.controlCode, title: row.controlTitle,
    endpointStatus: row.controlStatus, endpointValidFrom: row.controlValidFrom, endpointValidTo: row.controlValidTo,
    status: row.status, validFrom: row.validFrom, validTo: row.validTo,
  })), [requirementId]);

  if (!permissions.view) return null;
  return <ControlCatalogAssignmentsTab load={load} edit={edit}
    titleKey="requirementControlAssignment.inverse.title" pickerTitleKey="requirementControlAssignment.inverse.select"
    searchKey="requirementControlAssignment.selection.search" inactiveKey="requirementControlAssignment.inverse.inactive"
    pickerErrorKey="requirementControlAssignment.errors.generic" />;
}
