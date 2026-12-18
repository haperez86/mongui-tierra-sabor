package co.mongui.gestion.options.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import co.mongui.gestion.options.domain.OptionGroup;

public interface OptionGroupRepository extends JpaRepository<OptionGroup, Long> {

    List<OptionGroup> findAllByOrderBySortOrderAscIdAsc();

    List<OptionGroup> findByActiveTrueOrderBySortOrderAscIdAsc();

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);

    @Query("select coalesce(max(g.sortOrder), -1) from OptionGroup g")
    int maxSortOrder();
}
