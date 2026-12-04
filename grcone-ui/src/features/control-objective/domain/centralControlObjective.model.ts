import type { RiskControlObjectiveAssignment, RiskControlObjectiveAssignmentChange } from "@/features/risk-control-objective-assignment";
import type { DocumentAggregateRequest } from "@/features/document";
import type { CentralSubprocessControlObjectiveScope } from "@/features/control-objective-scope";
import type { ControlControlObjectiveAssignment } from "@/features/control-control-objective-assignment";

export type CentralControlObjectiveStatus = "ACTIVE" | "INACTIVE" | "DELETED";
export type CentralControlObjectiveEditableStatus = Exclude<CentralControlObjectiveStatus, "DELETED">;

export interface CentralControlObjectiveSummary {
  id: string;
  code: string;
  title: string;
  objectiveClass: string | null;
  status: CentralControlObjectiveStatus;
  validFrom: string | null;
  validTo: string | null;
  version: number;
}

export interface CentralControlObjectiveDetail extends CentralControlObjectiveSummary {
  relations?: Pick<CentralControlObjectiveMutationResponse, "riskAssignments" | "subprocessScopes" | "controlAssignments">;
  description: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  deletedAt: string | null;
  deletedBy: string | null;
}

interface ControlObjectiveSubprocessSelection {
  subprocessId: string;
  version: number;
}

export interface CreateCentralControlObjectiveCommand {
  code: string;
  title: string;
  description: string | null;
  objectiveClass: string | null;
  validFrom: string | null;
  validTo: string | null;
  documents: DocumentAggregateRequest;
  riskAssignments: RiskControlObjectiveAssignmentChange[];
  initialSubprocesses?: ControlObjectiveSubprocessSelection[];
}

export interface UpdateCentralControlObjectiveCommand {
  version: number;
  title: string;
  description: string | null;
  objectiveClass: string | null;
  status: CentralControlObjectiveEditableStatus;
  validFrom: string | null;
  validTo: string | null;
  documents: DocumentAggregateRequest;
  riskAssignments: RiskControlObjectiveAssignmentChange[];
  subprocessesToAdd?: ControlObjectiveSubprocessSelection[];
  controlsToAdd?: { controlId: string; version: number }[];
}

export interface CentralControlObjectiveMutationResponse {
  entity: CentralControlObjectiveDetail;
  entityId: string;
  revisionId: string;
  version: number;
  finalizedDocuments: unknown[];
  riskAssignments: RiskControlObjectiveAssignment[];
  subprocessScopes?: CentralSubprocessControlObjectiveScope[];
  controlAssignments?: ControlControlObjectiveAssignment[];
}

export interface CentralControlObjectiveRevisionResponse {
  entityId: string;
  revisionId: string;
  version: number;
}
