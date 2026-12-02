package com.digiaudit.grcone.modules.organization.domain.repository;

import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus;
import com.digiaudit.grcone.modules.organization.api.dto.OrganizationGlobalControlView;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface OrganizationGlobalControlAssignmentRepository {
    Map<UUID, List<OrganizationGlobalControlView>> listByOrganization(UUID organizationId);

    List<Assignment> assignments(UUID organizationId);

    Assignment insert(UUID organizationId, UUID globalControlId, UUID actorId);

    Assignment changeStatus(Assignment before, MasterDataLifecycleStatus status, UUID actorId);

    record Assignment(UUID id, UUID profileId, UUID organizationId, UUID globalControlId,
            MasterDataLifecycleStatus status, long version) {
    }
}
