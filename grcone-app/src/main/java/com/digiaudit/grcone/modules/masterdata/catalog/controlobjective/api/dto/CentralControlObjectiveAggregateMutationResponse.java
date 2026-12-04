package com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto;

import com.digiaudit.grcone.modules.document.api.dto.DocumentCommandResponse;
import com.digiaudit.grcone.modules.masterdata.assignment.controlcontrolobjective.api.dto.CentralControlControlObjectiveAssignmentResponse;
import com.digiaudit.grcone.modules.masterdata.assignment.riskcontrolobjective.api.dto.CentralRiskControlObjectiveAssignmentResponse;
import com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto.CentralControlObjectiveResponse;
import com.digiaudit.grcone.modules.masterdata.scope.controlobjective.api.dto.CentralSubprocessControlObjectiveScopeResponse;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.UUID;

public record CentralControlObjectiveAggregateMutationResponse(
    UUID entityId,
    UUID revisionId,
    long version,
    List<DocumentCommandResponse> finalizedDocuments,
    List<CentralRiskControlObjectiveAssignmentResponse> riskAssignments, CentralControlObjectiveResponse entity,
    @JsonInclude(JsonInclude.Include.NON_NULL) List<CentralSubprocessControlObjectiveScopeResponse> subprocessScopes,
    @JsonInclude(JsonInclude.Include.NON_NULL) List<CentralControlControlObjectiveAssignmentResponse> controlAssignments) {
  public CentralControlObjectiveAggregateMutationResponse {
    riskAssignments = riskAssignments == null ? List.of() : List.copyOf(riskAssignments);
    finalizedDocuments = finalizedDocuments == null ? List.of() : List.copyOf(finalizedDocuments);
  }
}
