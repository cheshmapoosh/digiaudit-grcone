package com.digiaudit.grcone.modules.organization.api.dto;

import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus;
import java.util.UUID;

public record OrganizationGlobalControlView(UUID id, String code, String name, MasterDataLifecycleStatus status) {
}
