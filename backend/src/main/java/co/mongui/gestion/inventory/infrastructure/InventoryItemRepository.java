package co.mongui.gestion.inventory.infrastructure;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.inventory.domain.InventoryItem;
import jakarta.persistence.LockModeType;

public interface InventoryItemRepository extends JpaRepository<InventoryItem, Long> {

    /**
     * Bloquea la fila del artículo ({@code SELECT ... FOR UPDATE}): dos operaciones sobre el mismo artículo se ejecutan
     * una tras otra, así que ninguna decide con una existencia o un estado ya viejos.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from InventoryItem i where i.id = :id")
    Optional<InventoryItem> lockById(@Param("id") Long id);

    @Query("select i from InventoryItem i order by lower(i.name), i.id")
    List<InventoryItem> findAllOrdered();

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}
