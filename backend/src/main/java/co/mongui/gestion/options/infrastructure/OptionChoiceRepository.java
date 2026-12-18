package co.mongui.gestion.options.infrastructure;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.options.domain.OptionChoice;

public interface OptionChoiceRepository extends JpaRepository<OptionChoice, Long> {

    List<OptionChoice> findByGroupIdInOrderBySortOrderAscIdAsc(Collection<Long> groupIds);

    List<OptionChoice> findByGroupIdOrderBySortOrderAscIdAsc(Long groupId);

    boolean existsByGroupIdAndNameIgnoreCase(Long groupId, String name);

    boolean existsByGroupIdAndNameIgnoreCaseAndIdNot(Long groupId, String name, Long id);

    long countByGroupIdAndActiveTrue(Long groupId);

    @Query("select coalesce(max(c.sortOrder), -1) from OptionChoice c where c.groupId = :groupId")
    int maxSortOrder(@Param("groupId") Long groupId);
}
