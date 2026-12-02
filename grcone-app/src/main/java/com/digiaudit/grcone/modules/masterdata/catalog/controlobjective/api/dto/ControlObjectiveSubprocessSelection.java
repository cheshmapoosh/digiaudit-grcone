package com.digiaudit.grcone.modules.masterdata.catalog.controlobjective.api.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.util.UUID;

public record ControlObjectiveSubprocessSelection(
    @NotNull UUID subprocessId, @NotNull @PositiveOrZero Long version) {}
