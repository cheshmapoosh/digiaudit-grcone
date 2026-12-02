import type { DocumentAggregateRequest } from "@/features/document";
import type { RegulationRequirementChange } from "./regulationRequirementDrafts.model";
import type {
  DefinitionDetailFields,
  MutationResponse,
  RevisionMutationResponse,
} from "@/features/central-catalog/components/catalogPresentation.model";

export type CentralRegulationNodeType = "GROUP" | "REGULATION" | "REQUIREMENT";
export type RegulationParentCandidate = Pick<DefinitionDetailFields, "id" | "code" | "title" | "status">;

interface DefinitionAuditFields {
  createdAt: string;
  createdBy: string | null;
  updatedAt: string;
  updatedBy: string | null;
  deletedAt?: string | null;
  deletedBy?: string | null;
}

export interface CentralRegulationGroupSummary extends DefinitionDetailFields {
  parentGroupId: string | null;
  sortOrder: number;
}

export interface CentralRegulationGroupDetail
  extends CentralRegulationGroupSummary,
    DefinitionAuditFields {
  description: string | null;
}

export interface CentralRegulationSummary extends DefinitionDetailFields {
  regulationGroupId: string;
  sortOrder: number;
}

export interface CentralRegulationDetail
  extends CentralRegulationSummary,
    DefinitionAuditFields {
  description: string | null;
}

export interface CentralRegulationRequirementSummary
  extends DefinitionDetailFields {
  regulationId: string;
  sortOrder: number;
}

export interface CentralRegulationRequirementDetail
  extends CentralRegulationRequirementSummary,
    DefinitionAuditFields {
  description: string | null;
}

export type CentralRegulationAnySummary =
  | CentralRegulationGroupSummary
  | CentralRegulationSummary
  | CentralRegulationRequirementSummary;

export type CentralRegulationAnyDetail =
  | CentralRegulationGroupDetail
  | CentralRegulationDetail
  | CentralRegulationRequirementDetail;

interface CreateBase {
  code: string;
  title: string;
  description: string | null;
  sortOrder: number;
  validFrom: string | null;
  validTo: string | null;
  documents: DocumentAggregateRequest;
}

interface UpdateBase {
  version: number;
  title: string;
  description: string | null;
  validFrom: string | null;
  validTo: string | null;
  documents: DocumentAggregateRequest;
}

export interface CreateCentralRegulationGroupCommand extends CreateBase {
  parentGroupId: string | null;
}

export interface UpdateCentralRegulationGroupCommand extends UpdateBase {
  parentChange?: { parentGroupId: string | null };
  status?: "ACTIVE" | "INACTIVE";
  sortOrder?: number;
}

export interface MoveCentralRegulationGroupCommand {
  version: number;
  parentGroupId: string | null;
  sortOrder: number;
}

export interface CreateCentralRegulationCommand extends CreateBase {
  regulationGroupId: string;
  requirementChanges?: RegulationRequirementChange[];
}

export interface UpdateCentralRegulationCommand extends UpdateBase {
  parentChange?: { regulationGroupId: string };
  status?: "ACTIVE" | "INACTIVE";
  sortOrder?: number;
  requirementChanges?: RegulationRequirementChange[];
}

export interface MoveCentralRegulationCommand {
  version: number;
  regulationGroupId: string;
  sortOrder: number;
}

export interface CreateCentralRegulationRequirementCommand extends CreateBase {
  regulationId: string;
}

export interface UpdateCentralRegulationRequirementCommand extends UpdateBase {
  parentChange?: { regulationId: string };
  status?: "ACTIVE" | "INACTIVE";
  sortOrder?: number;
  controlsToAdd?: RequirementControlSelection[];
}

export interface RequirementControlSelection {
  controlId: string;
  version: number;
}

export interface MoveCentralRegulationRequirementCommand {
  version: number;
  regulationId: string;
  sortOrder: number;
}

export type CentralRegulationMutationResponse = MutationResponse & {
  entity: CentralRegulationAnyDetail;
  requirements?: CentralRegulationRequirementDetail[];
};
export type CentralRegulationRevisionResponse = RevisionMutationResponse;
