import {
    organizationCreateSchema,
    organizationLifecycleSchema,
    organizationUpdateSchema,
} from "@/features/organization";
import type {
    MasterDataAggregateMutationResponse,
    MasterDataRevisionMutationResponse,
    OrganizationLifecycleCommand,
    OrganizationNode,
    OrganizationNodeCreate,
    OrganizationNodeUpdate,
    OrganizationOwnerOption,
} from "@/features/organization";
import type { OrganizationRepo } from "../infra/organization.repo";
import { createOrganizationRepo } from "../infra/organization.factory";
import { sortOrganizations } from "../utils/organization.tree";

function normalizeCode(value: string): string {
    return value.trim().toLocaleUpperCase("en-US");
}

function normalizeOptionalDate(value: string | null | undefined): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
}

function normalizeRequiredText(value: string): string {
    return value.trim();
}

function normalizeOptionalText(value: string | null | undefined): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
}

function normalizeCreatePayload(payload: OrganizationNodeCreate): OrganizationNodeCreate {
    const parsed = organizationCreateSchema.parse(payload);

    return {
        code: normalizeCode(parsed.code),
        name: normalizeRequiredText(parsed.name),
        organizationType: parsed.organizationType,
        organizationTypeId: parsed.organizationTypeId,
        parentOrganizationId: parsed.parentOrganizationId?.trim() || null,
        ownerAssignments: parsed.ownerAssignments ?? [],
        globalControlIds: parsed.globalControlIds,
        subprocesses: parsed.subprocesses ?? [],
        localControlScopeChanges: parsed.localControlScopeChanges ?? [],
        localRiskScopeChanges: parsed.localRiskScopeChanges ?? [],
        localControlObjectiveScopeChanges: parsed.localControlObjectiveScopeChanges ?? [],
        localRequirementScopeChanges: parsed.localRequirementScopeChanges ?? [],
        localOrganizationPolicyChanges: parsed.localOrganizationPolicyChanges ?? [],
        localContextPolicyChanges: parsed.localContextPolicyChanges ?? [],
        localControlPolicyChanges: parsed.localControlPolicyChanges ?? [],
        localRequirementPolicyChanges: parsed.localRequirementPolicyChanges ?? [],
        organizationObjectiveChanges: parsed.organizationObjectiveChanges ?? [],
        location: normalizeOptionalText(parsed.location),
        description: normalizeOptionalText(parsed.description),
        validFrom: normalizeOptionalDate(parsed.validFrom),
        validTo: normalizeOptionalDate(parsed.validTo),
        documents: parsed.documents,
    };
}

function normalizeUpdatePayload(payload: OrganizationNodeUpdate): OrganizationNodeUpdate {
    const parsed = organizationUpdateSchema.parse(payload);

    return {
        version: parsed.version,
        name: normalizeRequiredText(parsed.name),
        organizationType: parsed.organizationType,
        organizationTypeId: parsed.organizationTypeId,
        status: parsed.status,
        parentOrganizationId: parsed.parentOrganizationId?.trim() || null,
        ownerAssignments: parsed.ownerAssignments ?? [],
        globalControlIds: parsed.globalControlIds,
        subprocesses: parsed.subprocesses ?? [],
        localControlScopeChanges: parsed.localControlScopeChanges ?? [],
        localRiskScopeChanges: parsed.localRiskScopeChanges ?? [],
        localControlObjectiveScopeChanges: parsed.localControlObjectiveScopeChanges ?? [],
        localRequirementScopeChanges: parsed.localRequirementScopeChanges ?? [],
        localOrganizationPolicyChanges: parsed.localOrganizationPolicyChanges ?? [],
        localContextPolicyChanges: parsed.localContextPolicyChanges ?? [],
        localControlPolicyChanges: parsed.localControlPolicyChanges ?? [],
        localRequirementPolicyChanges: parsed.localRequirementPolicyChanges ?? [],
        organizationObjectiveChanges: parsed.organizationObjectiveChanges ?? [],
        location: normalizeOptionalText(parsed.location),
        description: normalizeOptionalText(parsed.description),
        validFrom: normalizeOptionalDate(parsed.validFrom),
        validTo: normalizeOptionalDate(parsed.validTo),
        documents: parsed.documents,
    };
}

function normalizeLifecyclePayload(
    payload: OrganizationLifecycleCommand,
): OrganizationLifecycleCommand {
    return organizationLifecycleSchema.parse(payload);
}

export interface OrganizationService {
    ownerOptions(): Promise<OrganizationOwnerOption[]>;
    deletedOwners(id: string): Promise<import("../domain/organization.model").OrganizationOwnerAssignment[]>;
    list(): Promise<OrganizationNode[]>;
    getById(id: string): Promise<OrganizationNode | null>;
    create(payload: OrganizationNodeCreate): Promise<MasterDataAggregateMutationResponse>;
    update(
        id: string,
        payload: OrganizationNodeUpdate,
    ): Promise<MasterDataAggregateMutationResponse>;
    delete(
        id: string,
        payload: OrganizationLifecycleCommand,
    ): Promise<MasterDataRevisionMutationResponse>;
}

export function createOrganizationService(
    repo: OrganizationRepo,
): OrganizationService {
    return {
        ownerOptions: () => repo.ownerOptions(),
        deletedOwners: (id) => repo.deletedOwners(id),
        async list() {
            const items = await repo.list();
            return sortOrganizations(items);
        },

        async getById(id) {
            return repo.getById(id);
        },

        async create(payload) {
            return repo.create(normalizeCreatePayload(payload));
        },

        async update(id, payload) {
            return repo.update(id, normalizeUpdatePayload(payload));
        },

        async delete(id, payload) {
            return repo.delete(id, normalizeLifecyclePayload(payload));
        },

    };
}

const organizationRepo = createOrganizationRepo();
export const organizationService = createOrganizationService(organizationRepo);
