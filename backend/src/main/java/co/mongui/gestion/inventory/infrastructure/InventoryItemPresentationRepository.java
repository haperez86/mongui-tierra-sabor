package co.mongui.gestion.inventory.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.inventory.domain.InventoryItemPresentation;

public interface InventoryItemPresentationRepository extends JpaRepository<InventoryItemPresentation, Long> {

    @Query("select p from InventoryItemPresentation p where p.itemId = :itemId order by lower(p.name), p.id")
    List<InventoryItemPresentation> findByItem(@Param("itemId") Long itemId);

    boolean existsByItemId(Long itemId);

    boolean existsByItemIdAndNameIgnoreCase(Long itemId, String name);

    boolean existsByItemIdAndNameIgnoreCaseAndIdNot(Long itemId, String name, Long id);
}
