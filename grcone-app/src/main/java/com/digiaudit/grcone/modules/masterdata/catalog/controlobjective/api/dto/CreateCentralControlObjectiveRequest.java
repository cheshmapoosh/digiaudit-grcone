package com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto;

import com.digiaudit.grcone.modules.document.api.dto.DocumentAggregateBatchRequest;
import com.digiaudit.grcone.modules.masterdata.assignment.riskcontrolobjective.api.dto.CentralRiskControlObjectiveAssignmentChangeRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;

public record CreateCentralControlObjectiveRequest(
    @NotBlank String code,
    @NotBlank String title,
    String description,
    String objectiveClass,
    LocalDate validFrom,
    LocalDate validTo,
    @Valid DocumentAggregateBatchRequest documents,
    @Valid List<CentralRiskControlObjectiveAssignmentChangeRequest> riskAssignments,
    List<@NotNull @Valid ControlObjectiveSubprocessSelection> initialSubprocesses) {}
