package com.digiaudit.grcone.modules.organization.application;

import com.digiaudit.grcone.common.exception.UnprocessableEntityException;
import com.digiaudit.grcone.common.security.ProfileContext;
import com.digiaudit.grcone.modules.masterdata.globalcontrol.domain.GlobalControlRepository;
import com.digiaudit.grcone.modules.masterdata.revision.application.MasterDataRevisionActorProvider;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionExecutionContext;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionMutationGuard;
import com.digiaudit.grcone.modules.masterdata.revision.domain.RevisionContentResult;
import com.digiaudit.grcone.modules.masterdata.revision.domain.RevisionEntityType;
import com.digiaudit.grcone.modules.masterdata.revision.domain.RevisionOperationType;
import com.digiaudit.grcone.modules.masterdata.security.MasterDataAuthorizationService;
import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataHierarchyKey;
import com.digiaudit.grcone.modules.organization.api.dto.OrganizationGlobalControlView;
import com.digiaudit.grcone.modules.organization.domain.repository.OrganizationGlobalControlAssignmentRepository;
import com.digiaudit.grcone.modules.organization.domain.repository.OrganizationGlobalControlAssignmentRepository.Assignment;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import static com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus.ACTIVE;
import static com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus.DELETED;

@Service
@RequiredArgsConstructor
public class OrganizationGlobalControlAssignmentService {
    private final OrganizationGlobalControlAssignmentRepository assignments;
    private final GlobalControlRepository controls;
    private final MasterDataAuthorizationService authorization;
    private final RevisionMutationGuard guard;
    private final MasterDataRevisionActorProvider actors;
    private final ObjectMapper json;

    public List<OrganizationGlobalControlView> list(UUID organizationId) {
        return listByOrganization(organizationId).getOrDefault(organizationId, List.of());
    }

    public Map<UUID, List<OrganizationGlobalControlView>> listByOrganization(UUID organizationId) {
        return authorization.canView("CONTROL") ? assignments.listByOrganization(organizationId) : Map.of();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public List<Change> prepare(RevisionExecutionContext context, UUID organizationId, List<UUID> requestedIds) {
        if (requestedIds == null) return List.of();

        requireGuards(context);
        authorization.requireManageWithReference("ORGANIZATION", "CONTROL");
        if (requestedIds.stream().anyMatch(Objects::isNull) || requestedIds.stream().distinct().count() != requestedIds.size()) {
            throw new UnprocessableEntityException("INVALID_ORGANIZATION_GLOBAL_CONTROL_SELECTION",
                "organization.globalControls.invalidSelection", "Select distinct Global Controls");
        }
        Set<UUID> desired = Set.copyOf(requestedIds);
        var current = assignments.assignments(organizationId);
        Map<UUID, Assignment> byControl = current.stream()
            .collect(Collectors.toMap(Assignment::globalControlId, Function.identity()));
        List<Change> changes = new ArrayList<>();
        for (UUID id : desired) {
            Assignment before = byControl.get(id);
            if (before != null && before.status() == ACTIVE) continue;

            changes.add(new Change(id, before, before == null ? RevisionOperationType.CREATE : RevisionOperationType.RESTORE));
        }
        for (Assignment before : current) {
            if (before.status() == ACTIVE && !desired.contains(before.globalControlId())) {
                changes.add(new Change(before.globalControlId(), before, RevisionOperationType.DELETE));
            }
        }
        UUID profile = ProfileContext.requireId();
        changes.sort(Comparator.comparing(change -> change.controlId().toString()));
        for (Change change : changes) {
            controls.lockByIdInProfile(change.controlId(), profile)
                .filter(row -> change.operation() == RevisionOperationType.DELETE || row.getStatus() == ACTIVE)
                .orElseThrow(() -> new UnprocessableEntityException("ORGANIZATION_GLOBAL_CONTROL_UNAVAILABLE",
                    "organization.globalControls.unavailable", "Choose an active Global Control in the selected profile"));
        }
        return List.copyOf(changes);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public List<RevisionContentResult> apply(RevisionExecutionContext context, UUID organizationId, List<Change> plan) {
        if (plan.isEmpty()) return List.of();

        requireGuards(context);
        UUID actorId = actors.currentActorId();
        JsonNode validation = json.valueToTree(Map.of("validated", true));
        List<RevisionContentResult> contents = new ArrayList<>();
        for (Change change : plan) {
            Assignment before = change.before();
            Assignment after = before == null
                ? assignments.insert(organizationId, change.controlId(), actorId)
                : assignments.changeStatus(before, change.operation() == RevisionOperationType.DELETE ? DELETED : ACTIVE, actorId);
            contents.add(RevisionContentResult.completed(RevisionEntityType.ORGANIZATION_GLOBAL_CONTROL_ASSIGNMENT,
                after.id(), change.operation(), before == null ? null : before.version(),
                before == null ? null : json.valueToTree(before), json.valueToTree(after), after.version(), validation));
        }
        return List.copyOf(contents);
    }

    private void requireGuards(RevisionExecutionContext context) {
        guard.requireHierarchyGuard(context, MasterDataHierarchyKey.GLOBAL_CONTROL);
        guard.requireHierarchyGuard(context, MasterDataHierarchyKey.ORGANIZATION);
    }

    public record Change(UUID controlId, Assignment before, RevisionOperationType operation) {
    }
}
