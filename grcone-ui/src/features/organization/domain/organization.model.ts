import type { OrganizationLocalDraftFields, OrganizationLocalResult } from "@/features/local-master-data/domain/organizationLocal.model";
import type { OrganizationObjectiveChange } from "@/features/objective";
import type { AuditFields } from "@/shared/domain/audit.model";
import type { DocumentAggregateRequest, DocumentCommandResponse } from "@/features/document";
import type { LocalContextChange, LocalContextRow } from "@/features/local-master-data";

export type OrganizationStatus = "ACTIVE" | "INACTIVE" | "DELETED";
export type OrganizationEditableStatus = "ACTIVE" | "INACTIVE";

export const ORGANIZATION_TYPES = [
    "HOLDING",
    "COMPANY",
    "DEPUTY",
    "OFFICE",
    "MANAGEMENT",
    "DEPARTMENT",
    "BRANCH",
    "UNIT",
    "COMMITTEE",
    "GROUP",
    "OTHER",
] as const;

export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export interface OrganizationGlobalControl {
    id: string;
    code: string;
    name: string;
    status: OrganizationStatus;
}

export interface OrganizationOwnerOption { id: string; displayLabel: string; username: string; roleCode: string }
export interface OrganizationOwnerAssignment {
    assignmentId: string; profileId: string; organizationId: string; userId: string;
    displayLabel: string; username: string; roleCode: string | null; eligible: boolean; status: OrganizationStatus; version: number;
}
export interface OrganizationOwnerChange {
    operation: "CREATE_OR_RESTORE" | "ACTIVATE" | "INACTIVATE" | "DELETE" | "RESTORE"; userId: string; assignmentId?: string; version?: number;
}

export interface MasterDataRevisionMutationResponse {
    entityId: string;
    revisionId: string;
    version: number;
}

export interface MasterDataAggregateMutationResponse extends MasterDataRevisionMutationResponse {
    finalizedDocuments: DocumentCommandResponse[];
    organization: OrganizationNode;
    localRelationships?: OrganizationLocalResult | null;
    subprocesses?: { revisionId: string; rows: LocalContextRow[] } | null;
}

export interface OrganizationNode extends AuditFields {
    localRelationships?: OrganizationLocalResult | null;
    id: string;
    code: string;
    name: string;
    organizationType: OrganizationType;
    organizationTypeId?: string;
    organizationTypeName?: string | null;
    ownerAssignments?: OrganizationOwnerAssignment[];
    globalControls?: OrganizationGlobalControl[];
    parentOrganizationId: string | null;
    displayLabel: string;
    status: OrganizationStatus;
    location?: string | null;
    description?: string | null;
    validFrom?: string | null;
    validTo?: string | null;
    version: number;
}

export type OrganizationReadonlyKeys =
    | "id"
    | "displayLabel"
    | "version"
    | "createdAt"
    | "updatedAt"
    | "createdBy"
    | "updatedBy"
    | "deletedAt"
    | "deletedBy";

export interface OrganizationNodeCreate extends OrganizationLocalDraftFields {
    organizationObjectiveChanges?: OrganizationObjectiveChange[];
    code: string;
    name: string;
    organizationType: OrganizationType;
    organizationTypeId: string;
    ownerAssignments?: OrganizationOwnerChange[];
    globalControlIds?: string[];
    subprocesses?: LocalContextChange[];
    parentOrganizationId?: string | null;
    location?: string | null;
    description?: string | null;
    validFrom?: string | null;
    validTo?: string | null;
    documents: DocumentAggregateRequest;
}

export interface OrganizationNodeUpdate extends OrganizationLocalDraftFields {
    organizationObjectiveChanges?: OrganizationObjectiveChange[];
    version: number;
    name: string;
    organizationType: OrganizationType;
    organizationTypeId: string;
    status: OrganizationEditableStatus;
    ownerAssignments?: OrganizationOwnerChange[];
    globalControlIds?: string[];
    subprocesses?: LocalContextChange[];
    parentOrganizationId?: string | null;
    location?: string | null;
    description?: string | null;
    validFrom?: string | null;
    validTo?: string | null;
    documents: DocumentAggregateRequest;
}

export interface OrganizationLifecycleCommand {
    version: number;
}
