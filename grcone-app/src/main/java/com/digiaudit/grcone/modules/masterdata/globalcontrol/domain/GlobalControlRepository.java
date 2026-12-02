package com.digiaudit.grcone.modules.masterdata.globalcontrol.domain;

import com.digiaudit.grcone.modules.masterdata.shared.domain.MasterDataLifecycleStatus;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GlobalControlRepository extends JpaRepository<GlobalControlEntity, UUID> {
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select e from GlobalControlEntity e where e.id = :id")
  Optional<GlobalControlEntity> lockById(@Param("id") UUID id);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select e from GlobalControlEntity e where e.id = :id and e.profileId = :profileId")
  Optional<GlobalControlEntity> lockByIdInProfile(@Param("id") UUID id, @Param("profileId") UUID profileId);

  List<GlobalControlEntity> findAllByOrderByTitleAscIdAsc();
  Optional<GlobalControlEntity> findByCode(String code);
  boolean existsByControlGroupIdAndStatusNot(UUID controlGroupId, MasterDataLifecycleStatus status);
}
