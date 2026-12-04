package co.mongui.gestion.inventory.infrastructure;

import java.time.Instant;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.inventory.domain.InventoryMovement;

public interface InventoryMovementRepository extends JpaRepository<InventoryMovement, Long> {

    boolean existsByItemId(Long itemId);

    /** Historial más reciente primero. {@code to} es exclusivo. Dos consultas para no depender de parámetros nulos. */
    @EntityGraph(attributePaths = { "item" })
    @Query("""
            select m from InventoryMovement m
            where m.createdAt >= :from and m.createdAt < :to
            order by m.createdAt desc, m.id desc
            """)
    Page<InventoryMovement> search(@Param("from") Instant from, @Param("to") Instant to, Pageable pageable);

    @EntityGraph(attributePaths = { "item" })
    @Query("""
            select m from InventoryMovement m
            where m.item.id = :itemId and m.createdAt >= :from and m.createdAt < :to
            order by m.createdAt desc, m.id desc
            """)
    Page<InventoryMovement> searchByItem(@Param("itemId") Long itemId, @Param("from") Instant from,
            @Param("to") Instant to, Pageable pageable);
}
