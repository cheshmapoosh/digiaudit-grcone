package com.digiaudit.grcone.modules.organization.infrastructure.persistence;

import com.digiaudit.grcone.common.exception.ConflictException;
import com.digiaudit.grcone.common.security.ProfileContext;
import com.digiaudit.grcone.modules.datasetprofile.application.ProfileTransactionPolicy;
import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus;
import com.digiaudit.grcone.modules.organization.api.dto.OrganizationGlobalControlView;
import com.digiaudit.grcone.modules.organization.domain.repository.OrganizationGlobalControlAssignmentRepository;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class JdbcOrganizationGlobalControlAssignmentRepository implements OrganizationGlobalControlAssignmentRepository {
    private final NamedParameterJdbcTemplate jdbc;

    @Override
    public Map<UUID, List<OrganizationGlobalControlView>> listByOrganization(UUID organizationId) {
        String selection = """
            select a.organization_id, g.id, g.code, g.name, g.status
            from organization_global_control_assignment a
            join global_control g on g.profile_id = a.profile_id and g.id = a.global_control_id
            where a.profile_id = :profile and a.status = 'ACTIVE'
            """;
        Map<String, byte[]> parameters = organizationId == null
            ? Map.of("profile", ProfileContext.raw(ProfileContext.requireId()))
            : scope(organizationId);
        if (organizationId != null) selection += " and a.organization_id = :organization";
        return jdbc.query(selection + " order by a.organization_id, g.code, g.id", parameters, rs -> {
            Map<UUID, List<OrganizationGlobalControlView>> byOrganization = new HashMap<>();
            while (rs.next()) {
                var row = new OrganizationGlobalControlView(uuid(rs.getBytes("id")), rs.getString("code"), rs.getString("name"),
                    MasterDataLifecycleStatus.valueOf(rs.getString("status")));
                byOrganization.computeIfAbsent(uuid(rs.getBytes("organization_id")), ignored -> new ArrayList<>()).add(row);
            }
            return byOrganization;
        });
    }

    @Override
    public List<Assignment> assignments(UUID organizationId) {
        ProfileTransactionPolicy.requireProtectedMutation();
        return jdbc.query("""
            select id, profile_id, organization_id, global_control_id, status, version
            from organization_global_control_assignment
            where profile_id = :profile and organization_id = :organization
            order by global_control_id
            """, scope(organizationId), (rs, row) -> new Assignment(
            uuid(rs.getBytes("id")), uuid(rs.getBytes("profile_id")), uuid(rs.getBytes("organization_id")),
            uuid(rs.getBytes("global_control_id")), MasterDataLifecycleStatus.valueOf(rs.getString("status")),
            rs.getLong("version")));
    }

    @Override
    public Assignment insert(UUID organizationId, UUID globalControlId, UUID actorId) {
        ProfileTransactionPolicy.requireProtectedMutation();
        UUID profile = ProfileContext.requireId();
        UUID id = UUID.randomUUID();
        jdbc.update("""
            insert into organization_global_control_assignment
                (id, profile_id, organization_id, global_control_id, status, version,
                 created_at, updated_at, created_by, updated_by)
            values (:id, :profile, :organization, :control, 'ACTIVE', 0,
                    systimestamp, systimestamp, :actor, :actor)
            """, Map.of("id", ProfileContext.raw(id), "profile", ProfileContext.raw(profile),
            "organization", ProfileContext.raw(organizationId), "control", ProfileContext.raw(globalControlId),
            "actor", ProfileContext.raw(actorId)));
        return new Assignment(id, profile, organizationId, globalControlId, MasterDataLifecycleStatus.ACTIVE, 0);
    }

    @Override
    public Assignment changeStatus(Assignment before, MasterDataLifecycleStatus status, UUID actorId) {
        ProfileTransactionPolicy.requireProtectedMutation();
        int updated = jdbc.update("""
            update organization_global_control_assignment
            set status = :status, version = version + 1, updated_at = systimestamp, updated_by = :actor,
                deleted_at = case when :status = 'DELETED' then systimestamp else null end,
                deleted_by = case when :status = 'DELETED' then :actor else null end
            where profile_id = :profile and id = :id and version = :version
            """, Map.of("status", status.name(), "actor", ProfileContext.raw(actorId),
            "profile", ProfileContext.raw(ProfileContext.requireId()), "id", ProfileContext.raw(before.id()),
            "version", before.version()));
        if (updated != 1) {
            throw new ConflictException("VERSION_CONFLICT", "error.masterdata.v2.versionConflict",
                "Organization Global Control assignment version conflict");
        }
        return new Assignment(before.id(), before.profileId(), before.organizationId(), before.globalControlId(),
            status, before.version() + 1);
    }

    private static Map<String, byte[]> scope(UUID organizationId) {
        return Map.of("profile", ProfileContext.raw(ProfileContext.requireId()),
            "organization", ProfileContext.raw(organizationId));
    }

    private static UUID uuid(byte[] bytes) {
        ByteBuffer buffer = ByteBuffer.wrap(bytes);
        return new UUID(buffer.getLong(), buffer.getLong());
    }
}
