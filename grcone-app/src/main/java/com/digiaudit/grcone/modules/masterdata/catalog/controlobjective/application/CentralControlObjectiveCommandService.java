package com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.application;

import com.digiaudit.grcone.common.exception.ConflictException;
import com.digiaudit.grcone.common.exception.NotFoundException;
import com.digiaudit.grcone.common.exception.UnprocessableEntityException;
import com.digiaudit.grcone.modules.document.api.dto.DocumentAggregateBatchRequest;
import com.digiaudit.grcone.modules.document.api.dto.DocumentCommandResponse;
import com.digiaudit.grcone.modules.document.application.DocumentCommandService;
import com.digiaudit.grcone.modules.document.domain.DocumentLinkTargetType;
import com.digiaudit.grcone.modules.masterdata.assignment.controlcontrolobjective.api.dto.CentralControlControlObjectiveAssignmentResponse;
import com.digiaudit.grcone.modules.masterdata.assignment.controlcontrolobjective.application.CentralControlControlObjectiveAssignmentQueryService;
import com.digiaudit.grcone.modules.masterdata.catalog.control.application.CentralControlCommandService;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto.CreateCentralControlObjectiveRequest;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto.UpdateCentralControlObjectiveRequest;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.domain.entity.CentralControlObjectiveEntity;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.domain.repository.CentralControlObjectiveRepository;
import com.digiaudit.grcone.modules.masterdata.catalog.shared.application.CatalogCommandSupport;
import com.digiaudit.grcone.modules.masterdata.process.application.ProcessService;
import com.digiaudit.grcone.modules.masterdata.scope.controlobjective.api.dto.CentralSubprocessControlObjectiveScopeResponse;
import com.digiaudit.grcone.modules.masterdata.scope.controlobjective.application.CentralSubprocessControlObjectiveScopeQueryService;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto.CentralControlObjectiveAggregateMutationResponse;
import com.digiaudit.grcone.modules.masterdata.revision.application.MasterDataRevisionActorProvider;
import com.digiaudit.grcone.modules.masterdata.revision.application.MasterDataRevisionCoordinator;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionExecutionContext;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionExecutionResult;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionOperationResult;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionOperation;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionRequest;
import com.digiaudit.grcone.modules.masterdata.revision.application.RevisionMutationGuard;
import com.digiaudit.grcone.modules.masterdata.revision.domain.RevisionContentResult;
import com.digiaudit.grcone.modules.masterdata.revision.domain.RevisionEntityType;
import com.digiaudit.grcone.modules.masterdata.revision.domain.RevisionOperationType;
import com.digiaudit.grcone.modules.masterdata.security.MasterDataAuthorizationService;
import com.digiaudit.grcone.modules.masterdata.shared.api.dto.MasterDataRevisionMutationResponse;
import com.digiaudit.grcone.modules.masterdata.shared.application.MasterDataStructuralDependencyChecker;
import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus;
import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataHierarchyKey;
import com.digiaudit.grcone.modules.masterdata.assignment.riskcontrolobjective.application.CentralRiskControlObjectiveAssignmentAggregateService;
import com.digiaudit.grcone.modules.masterdata.assignment.riskcontrolobjective.api.dto.CentralRiskControlObjectiveAssignmentChangeRequest;
import com.digiaudit.grcone.modules.masterdata.assignment.riskcontrolobjective.api.dto.CentralRiskControlObjectiveAssignmentChangeOperation;
import com.digiaudit.grcone.modules.masterdata.catalog.risk.api.dto.UpdateCentralRiskTemplateRequest.AssignmentOperation;
import com.digiaudit.grcone.modules.masterdata.catalog.risk.api.dto.UpdateCentralRiskTemplateRequest.ControlObjectiveChange;
import com.digiaudit.grcone.modules.masterdata.assignment.riskcontrolobjective.api.dto.CentralRiskControlObjectiveAssignmentResponse;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto.CentralControlObjectiveResponse;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.mapper.CentralControlObjectiveMapper;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CentralControlObjectiveCommandService {
  private final CentralControlObjectiveRepository repository;
  private final MasterDataRevisionCoordinator revisionCoordinator;
  private final MasterDataRevisionActorProvider actorProvider;
  private final DocumentCommandService documentCommandService;
  private final CatalogCommandSupport support;
  private final MasterDataStructuralDependencyChecker dependencyChecker;
  private final MasterDataAuthorizationService authorization;
  private final RevisionMutationGuard mutationGuard;
  private final CentralRiskControlObjectiveAssignmentAggregateService riskAssignments;
  private final Clock clock;
  private final CentralControlObjectiveMapper mapper;
  private final ProcessService processes;
  private final CentralSubprocessControlObjectiveScopeQueryService subprocessScopes;
  private final CentralControlCommandService controls;
  private final CentralControlControlObjectiveAssignmentQueryService controlAssignments;

  public CentralControlObjectiveCommandService(
      CentralControlObjectiveRepository repository,
      MasterDataRevisionCoordinator revisionCoordinator,
      MasterDataRevisionActorProvider actorProvider,
      DocumentCommandService documentCommandService,
      CatalogCommandSupport support,
      MasterDataStructuralDependencyChecker dependencyChecker,
      MasterDataAuthorizationService authorization,
      RevisionMutationGuard mutationGuard,
      CentralRiskControlObjectiveAssignmentAggregateService riskAssignments,
      @Qualifier("masterDataRevisionClock") Clock clock, CentralControlObjectiveMapper mapper,
      ProcessService processes, CentralSubprocessControlObjectiveScopeQueryService subprocessScopes,
      CentralControlCommandService controls, CentralControlControlObjectiveAssignmentQueryService controlAssignments) {
    this.repository = repository;
    this.revisionCoordinator = revisionCoordinator;
    this.actorProvider = actorProvider;
    this.documentCommandService = documentCommandService;
    this.support = support;
    this.dependencyChecker = dependencyChecker;
    this.authorization = authorization;
    this.mutationGuard = mutationGuard;
    this.riskAssignments = riskAssignments;
    this.clock = clock;
    this.mapper = mapper;
    this.processes = processes;
    this.subprocessScopes = subprocessScopes;
    this.controls = controls;
    this.controlAssignments = controlAssignments;
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public List<RiskTemplateControlObjectiveChange> lockRiskTemplateChanges(
      RevisionExecutionContext context, List<ControlObjectiveChange> changes) {
    if (changes == null || changes.isEmpty()) return List.of();
    mutationGuard.requireHierarchyGuard(context, MasterDataHierarchyKey.CONTROL);
    mutationGuard.requireHierarchyGuard(context, MasterDataHierarchyKey.RISK);
    authorization.requireManageWithReference("CONTROL", "RISK");
    var ordered = new TreeMap<UUID, ControlObjectiveChange>();
    for (var change : changes) {
      if (ordered.putIfAbsent(change.controlObjectiveId(), change) != null) {
        throw new UnprocessableEntityException("ASSIGNMENT_CHANGE_INVALID",
            "error.masterdata.centralAssignment.invalidChange", "Duplicate ControlObjective in Risk Template changes");
      }
    }
    List<RiskTemplateControlObjectiveChange> locked = new ArrayList<>();
    for (var change : ordered.values()) {
      var target = lock(change.controlObjectiveId());
      target.requireNotDeleted();
      if (change.operation() == AssignmentOperation.CREATE_OR_RESTORE) {
        support.assertVersion(target, support.requireVersion(change.controlObjectiveVersion()));
      }
      locked.add(new RiskTemplateControlObjectiveChange(target, change));
    }
    return locked;
  }

  public record RiskTemplateControlObjectiveChange(CentralControlObjectiveEntity target, ControlObjectiveChange change) {}

  @Transactional(propagation = Propagation.MANDATORY)
  public List<RevisionContentResult> applyRiskTemplateChanges(
      RevisionExecutionContext context, UUID riskTemplateId, List<RiskTemplateControlObjectiveChange> changes) {
    List<RevisionContentResult> contents = new ArrayList<>();
    for (var locked : changes) {
      var target = locked.target();
      var change = locked.change();
      var operation = CentralRiskControlObjectiveAssignmentChangeOperation.valueOf(change.operation().name());
      var prepared = riskAssignments.prepareFromRiskTemplate(context, target,
          new CentralRiskControlObjectiveAssignmentChangeRequest(operation, riskTemplateId,
              change.assignmentId(), change.version(), null, null, null));
      long version = target.getVersion();
      JsonNode before = snapshot(target);
      target.riskAssignmentsChanged(actorProvider.currentActorId(), Instant.now(clock));
      var saved = repository.saveAndFlush(target);
      contents.addAll(completed(context, saved, RevisionOperationType.UPDATE, version, before).contentResults());
      contents.addAll(riskAssignments.applyChanges(prepared, saved));
    }
    return contents;
  }

  public CentralControlObjectiveAggregateMutationResponse create(
      CreateCentralControlObjectiveRequest request) {
    String code = support.normalizeCode(request.code());
    String title = support.normalizeTitle(request.title());
    String description = support.normalizeDescription(request.description());
    String objectiveClass = normalizeObjectiveClass(request.objectiveClass());
    support.validateValidity(request.validFrom(), request.validTo());
    AtomicReference<CentralControlObjectiveResponse> canonicalEntity = new AtomicReference<>();
    AtomicReference<List<DocumentCommandResponse>> documents = new AtomicReference<>(List.of());
    AtomicReference<List<CentralRiskControlObjectiveAssignmentResponse>> canonicalRiskAssignments = new AtomicReference<>(List.of());
    AtomicReference<List<CentralSubprocessControlObjectiveScopeResponse>> canonicalScopes = new AtomicReference<>();
    boolean hasInitialSubprocesses = !isEmpty(request.initialSubprocesses());

    try {
      RevisionRequest revisionRequest = RevisionRequest.central(
          "Create central control objective " + code,
          "Central Control Objective create",
          null);
      RevisionOperation operation = context -> {
                if (hasInitialSubprocesses) {
                  requireSubprocessAttachmentAccess();
                }
                DocumentCommandService.PreparedAggregateContext prepared =
                    documentCommandService.prepareAggregate(request.documents());
                var initialSubprocesses = processes.lockControlObjectiveSubprocesses(context, request.initialSubprocesses());
                riskAssignments.lockEndpoints(context, request.riskAssignments());
                CentralControlObjectiveEntity entity = repository.findByCode(code).orElse(null);
                RevisionOperationType operationType;
                Long expectedVersion;
                JsonNode before;
                UUID actorId = actorProvider.currentActorId();
                Instant now = Instant.now(clock);

                if (entity == null) {
                  entity =
                      CentralControlObjectiveEntity.create(
                          UUID.randomUUID(),
                          code,
                          title,
                          description,
                          objectiveClass,
                          request.validFrom(),
                          request.validTo(),
                          actorId,
                          now);
                  operationType = RevisionOperationType.CREATE;
                  expectedVersion = null;
                  before = null;
                } else {
                  if (entity.getStatus() == MasterDataLifecycleStatus.ACTIVE) {
                    throw support.duplicate(code);
                  }
                  before = snapshot(entity);
                  expectedVersion = entity.getVersion();
                  if (entity.getStatus() == MasterDataLifecycleStatus.DELETED) {
                    entity.restoreFromCreate(
                        title,
                        description,
                        objectiveClass,
                        request.validFrom(),
                        request.validTo(),
                        actorId,
                        now);
                    operationType = RevisionOperationType.RESTORE;
                  } else {
                    entity.reactivateFromCreate(
                        title,
                        description,
                        objectiveClass,
                        request.validFrom(),
                        request.validTo(),
                        actorId,
                        now);
                    operationType = RevisionOperationType.ACTIVATE;
                  }
                }

                CentralRiskControlObjectiveAssignmentAggregateService.PreparedChanges preparedRiskAssignments =
                    riskAssignments.prepare(context, entity, MasterDataLifecycleStatus.ACTIVE, request.riskAssignments());
                CentralControlObjectiveEntity saved = repository.saveAndFlush(entity);
                canonicalEntity.set(mapper.toResponse(saved));
                documents.set(
                    documentCommandService.finalizePreparedAggregate(
                        prepared,
                        DocumentLinkTargetType.CENTRAL_CONTROL_OBJECTIVE,
                        saved.getId(),
                        "MD_CONTROL_MANAGE"));
                CentralRiskControlObjectiveAssignmentAggregateService.ApplyResult riskAssignmentsResult = riskAssignments.apply(preparedRiskAssignments, saved);
                canonicalRiskAssignments.set(riskAssignmentsResult.canonicalRows());
                var scopeContents = processes.attachControlObjective(context, initialSubprocesses, saved);
                if (hasInitialSubprocesses) canonicalScopes.set(subprocessScopes.listForControlObjective(saved.getId(), null, null));
                return combine(
                    context,
                    completed(context, saved, operationType, expectedVersion, before),
                    riskAssignmentsResult.revisionContents(), scopeContents);
              };
      var guards = requiredGuards(request.riskAssignments(), hasInitialSubprocesses, false);
      RevisionExecutionResult result = guards.isEmpty()
          ? revisionCoordinator.execute(revisionRequest, operation)
          : revisionCoordinator.executeStructural(guards, revisionRequest, operation);
      return aggregateResponse(result, documents.get(), canonicalRiskAssignments.get(),
          canonicalEntity.get(), canonicalScopes.get(), null);
    } catch (DataIntegrityViolationException exception) {
      throw support.translateBusinessKeyViolation(
          exception, "UK_CENTRAL_CONTROL_OBJECTIVE_CODE", code);
    }
  }

  public CentralControlObjectiveAggregateMutationResponse update(
      UUID id, UpdateCentralControlObjectiveRequest request) {
    long expectedVersion = support.requireVersion(request.version());
    String title = support.normalizeTitle(request.title());
    String description = support.normalizeDescription(request.description());
    String objectiveClass = normalizeObjectiveClass(request.objectiveClass());
    MasterDataLifecycleStatus requestedStatus = requireEditableStatus(request.status());
    support.validateValidity(request.validFrom(), request.validTo());
    AtomicReference<CentralControlObjectiveResponse> canonicalEntity = new AtomicReference<>();
    AtomicReference<List<DocumentCommandResponse>> documents = new AtomicReference<>(List.of());
    AtomicReference<List<CentralRiskControlObjectiveAssignmentResponse>> canonicalRiskAssignments = new AtomicReference<>(List.of());
    AtomicReference<List<CentralSubprocessControlObjectiveScopeResponse>> canonicalScopes = new AtomicReference<>();
    AtomicReference<List<CentralControlControlObjectiveAssignmentResponse>> canonicalControlAssignments = new AtomicReference<>();
    boolean hasSubprocessesToAdd = !isEmpty(request.subprocessesToAdd());
    boolean hasControlsToAdd = !isEmpty(request.controlsToAdd());

    RevisionRequest revisionRequest = RevisionRequest.central(
        "Update central control objective " + id,
        "Central Control Objective update",
        null);
    RevisionOperation operation = context -> {
              if (hasSubprocessesToAdd) {
                requireSubprocessAttachmentAccess();
              }
              DocumentCommandService.PreparedAggregateContext prepared =
                  documentCommandService.prepareAggregate(request.documents());
              var selectedSubprocesses = processes.lockControlObjectiveSubprocesses(context, request.subprocessesToAdd());
              var selectedControls = controls.lockControlObjectiveControls(context, request.controlsToAdd());
              riskAssignments.lockEndpoints(context, request.riskAssignments());
              CentralControlObjectiveEntity entity = lock(id);
              support.assertVersion(entity, expectedVersion);
              if (entity.getStatus() == MasterDataLifecycleStatus.DELETED) {
                throw notFound(id);
              }
              JsonNode before = snapshot(entity);
              CentralRiskControlObjectiveAssignmentAggregateService.PreparedChanges preparedRiskAssignments =
                  riskAssignments.prepare(context, entity, requestedStatus, request.riskAssignments());
              if (sameDefinition(
                      entity, title, description, objectiveClass, requestedStatus, request)
                  && isEmpty(request.documents()) && !preparedRiskAssignments.changed()
                  && selectedSubprocesses.isEmpty() && selectedControls.isEmpty()) {
                throw new UnprocessableEntityException(
                    "NO_CHANGE", "error.masterdata.v2.noChange", "The command contains no change");
              }

              UUID actorId = actorProvider.currentActorId();
              Instant now = Instant.now(clock);
              entity.update(
                  title,
                  description,
                  objectiveClass,
                  request.validFrom(),
                  request.validTo(),
                  actorId,
                  now);
              if (entity.getStatus() != requestedStatus) {
                if (requestedStatus == MasterDataLifecycleStatus.ACTIVE) {
                  entity.activate(actorId, now);
                } else {
                  entity.inactivate(actorId, now);
                }
              }

              CentralControlObjectiveEntity saved = repository.saveAndFlush(entity);
                canonicalEntity.set(mapper.toResponse(saved));
              var scopeContents = processes.attachControlObjective(context, selectedSubprocesses, saved);
              if (hasSubprocessesToAdd) canonicalScopes.set(subprocessScopes.listForControlObjective(saved.getId(), null, null));
              documents.set(
                  documentCommandService.finalizePreparedAggregate(
                      prepared,
                      DocumentLinkTargetType.CENTRAL_CONTROL_OBJECTIVE,
                      saved.getId(),
                      "MD_CONTROL_MANAGE"));
              CentralRiskControlObjectiveAssignmentAggregateService.ApplyResult riskAssignmentsResult = riskAssignments.apply(preparedRiskAssignments, saved);
              canonicalRiskAssignments.set(riskAssignmentsResult.canonicalRows());
              var controlContents = controls.applyControlObjectiveControls(context, saved, selectedControls);
              if (hasControlsToAdd) canonicalControlAssignments.set(controlAssignments.forControlObjective(saved.getId()));
              return combine(
                  context,
                  completed(context, saved, RevisionOperationType.UPDATE, expectedVersion, before),
                  riskAssignmentsResult.revisionContents(), controlContents, scopeContents);
            };
    var guards = requiredGuards(request.riskAssignments(), hasSubprocessesToAdd, hasControlsToAdd);
    RevisionExecutionResult result = guards.isEmpty()
        ? revisionCoordinator.execute(revisionRequest, operation)
        : revisionCoordinator.executeStructural(guards, revisionRequest, operation);
    return aggregateResponse(result, documents.get(), canonicalRiskAssignments.get(),
        canonicalEntity.get(), canonicalScopes.get(), canonicalControlAssignments.get());
  }

  public MasterDataRevisionMutationResponse activate(UUID id, Long version) {
    return lifecycle(id, version, RevisionOperationType.ACTIVATE);
  }

  public MasterDataRevisionMutationResponse inactivate(UUID id, Long version) {
    return lifecycle(id, version, RevisionOperationType.INACTIVATE);
  }

  public MasterDataRevisionMutationResponse delete(UUID id, Long version) {
    return lifecycle(id, version, RevisionOperationType.DELETE);
  }

  public MasterDataRevisionMutationResponse restore(UUID id, Long version) {
    return lifecycle(id, version, RevisionOperationType.RESTORE);
  }

  private MasterDataRevisionMutationResponse lifecycle(
      UUID id, Long requestedVersion, RevisionOperationType operationType) {
    long expectedVersion = support.requireVersion(requestedVersion);
    RevisionExecutionResult result =
        revisionCoordinator.executeStructural(
            List.of(MasterDataHierarchyKey.ACCOUNT_GROUP, MasterDataHierarchyKey.CONTROL, MasterDataHierarchyKey.RISK),
            RevisionRequest.central(
                operationType + " central control objective " + id,
                "Central Control Objective lifecycle",
                null),
            context -> {
              CentralControlObjectiveEntity entity = lock(id);
              support.assertVersion(entity, expectedVersion);
              support.validateLifecycle(entity, operationType);
              if (operationType == RevisionOperationType.DELETE
                  && dependencyChecker.centralControlObjectiveHasApprovedDependencies(id)) {
                throw new ConflictException(
                    "DEPENDENCY_EXISTS",
                    "error.masterdata.v2.dependencyExists",
                    "Control Objective has approved structural dependencies",
                    id);
              }
              JsonNode before = snapshot(entity);
              UUID actorId = actorProvider.currentActorId();
              Instant now = Instant.now(clock);
              switch (operationType) {
                case ACTIVATE -> entity.activate(actorId, now);
                case INACTIVATE -> entity.inactivate(actorId, now);
                case DELETE -> entity.delete(actorId, now);
                case RESTORE -> entity.restore(actorId, now);
                default -> throw new IllegalArgumentException("Unsupported lifecycle operation");
              }
              return completed(
                  context, repository.saveAndFlush(entity), operationType, expectedVersion, before);
            });
    return MasterDataRevisionMutationResponse.from(result.primaryResult());
  }

  private void requireSubprocessAttachmentAccess() {
    authorization.requireManageWithReference("CONTROL", "PROCESS");
    authorization.requireManageWithReference("PROCESS", "CONTROL");
  }

  private List<MasterDataHierarchyKey> requiredGuards(
      List<CentralRiskControlObjectiveAssignmentChangeRequest> riskAssignments, boolean hasSubprocesses, boolean hasControls) {
    var keys = new java.util.TreeSet<MasterDataHierarchyKey>(java.util.Comparator.comparing(Enum::name));
    if (!isEmpty(riskAssignments)) keys.addAll(List.of(MasterDataHierarchyKey.RISK));
    if (hasSubprocesses || hasControls) keys.add(MasterDataHierarchyKey.CONTROL);
    if (hasSubprocesses) keys.add(MasterDataHierarchyKey.PROCESS);
    return List.copyOf(keys);
  }

  private RevisionOperationResult completed(
      RevisionExecutionContext context,
      CentralControlObjectiveEntity entity,
      RevisionOperationType operationType,
      Long expectedVersion,
      JsonNode before) {
    return support.completed(
        context,
        entity,
        RevisionEntityType.CENTRAL_CONTROL_OBJECTIVE,
        operationType,
        expectedVersion,
        before,
        typedFields(entity));
  }

  @SafeVarargs
  private final RevisionOperationResult combine(RevisionExecutionContext context, RevisionOperationResult primary,
      List<com.digiaudit.grcone.modules.masterdata.revision.domain.RevisionContentResult>... relationContents) {
    var contents = new ArrayList<>(primary.contentResults());
    for (var relations : relationContents) contents.addAll(relations);
    return RevisionOperationResult.completed(context, primary.primaryResult(), contents);
  }

  private CentralControlObjectiveAggregateMutationResponse aggregateResponse(
      RevisionExecutionResult result,
      List<DocumentCommandResponse> documents,
      List<CentralRiskControlObjectiveAssignmentResponse> riskAssignments, CentralControlObjectiveResponse entity,
      List<CentralSubprocessControlObjectiveScopeResponse> subprocessScopes,
      List<CentralControlControlObjectiveAssignmentResponse> controlAssignments) {
    var primary = result.primaryResult();
    return new CentralControlObjectiveAggregateMutationResponse(
        primary.entityId(), primary.revisionId(), primary.version(), documents, riskAssignments, entity, subprocessScopes, controlAssignments);
  }

  private JsonNode snapshot(CentralControlObjectiveEntity entity) {
    return support.snapshot(entity, typedFields(entity));
  }

  private Map<String, Object> typedFields(CentralControlObjectiveEntity entity) {
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("objectiveClass", entity.getObjectiveClass());
    return fields;
  }

  private CentralControlObjectiveEntity lock(UUID id) {
    return repository.lockById(id).orElseThrow(() -> notFound(id));
  }

  private NotFoundException notFound(UUID id) {
    return new NotFoundException(
        "MASTER_DATA_NOT_FOUND",
        "error.masterdata.v2.notFound",
        "Control Objective not found",
        id);
  }

  private String normalizeObjectiveClass(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    String normalized = value.trim();
    if (normalized.length() > 255) {
      throw new UnprocessableEntityException(
          "INVALID_OBJECTIVE_CLASS",
          "error.masterdata.v2.invalidObjectiveClass",
          "Control Objective class exceeds 255 characters");
    }
    return normalized;
  }

  private MasterDataLifecycleStatus requireEditableStatus(MasterDataLifecycleStatus status) {
    if (status == null || status == MasterDataLifecycleStatus.DELETED) {
      throw new UnprocessableEntityException(
          "INVALID_LIFECYCLE_TRANSITION",
          "error.masterdata.v2.invalidLifecycleTransition",
          "Control Objective edit status must be ACTIVE or INACTIVE");
    }
    return status;
  }

  private boolean sameDefinition(
      CentralControlObjectiveEntity entity,
      String title,
      String description,
      String objectiveClass,
      MasterDataLifecycleStatus requestedStatus,
      UpdateCentralControlObjectiveRequest request) {
    return Objects.equals(entity.getTitle(), title)
        && Objects.equals(entity.getDescription(), description)
        && Objects.equals(entity.getObjectiveClass(), objectiveClass)
        && entity.getStatus() == requestedStatus
        && Objects.equals(entity.getValidFrom(), request.validFrom())
        && Objects.equals(entity.getValidTo(), request.validTo());
  }

  private boolean isEmpty(DocumentAggregateBatchRequest request) {
    return request == null
        || (request.newDocuments().isEmpty()
            && request.newVersions().isEmpty()
            && request.metadataUpdates().isEmpty());
  }

  private boolean isEmpty(List<?> values) {
    return values == null || values.isEmpty();
  }
}
