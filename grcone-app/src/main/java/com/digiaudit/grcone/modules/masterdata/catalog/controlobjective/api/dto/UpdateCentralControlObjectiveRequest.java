package com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto;

import com.digiaudit.grcone.modules.document.api.dto.DocumentAggregateBatchRequest;
import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus;
import com.digiaudit.grcone.modules.masterdata.assignment.riskcontrolobjective.api.dto.CentralRiskControlObjectiveAssignmentChangeRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record UpdateCentralControlObjectiveRequest(
    @NotNull Long version,
    @NotBlank String title,
    String description,
    String objectiveClass,
    @NotNull MasterDataLifecycleStatus status,
    LocalDate validFrom,
    LocalDate validTo,
    @Valid DocumentAggregateBatchRequest documents,
    @Valid List<CentralRiskControlObjectiveAssignmentChangeRequest> riskAssignments,
    List<@NotNull @Valid ControlObjectiveSubprocessSelection> subprocessesToAdd,
    List<@NotNull @Valid ControlSelection> controlsToAdd) {
  public record ControlSelection(@NotNull UUID controlId, @NotNull @PositiveOrZero Long version) {}
}
