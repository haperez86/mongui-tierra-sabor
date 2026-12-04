package co.mongui.gestion.menu.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.menu.domain.Product;
import jakarta.persistence.LockModeType;

public interface ProductRepository extends JpaRepository<Product, Long> {

    /** Producto con su categoría ya cargada: las respuestas la leen fuera de la transacción. */
    @Query("select p from Product p join fetch p.category where p.id = :id")
    java.util.Optional<Product> findDetailed(@Param("id") Long id);

    /** Bloquea la fila del producto (el inventario serializa así los cambios de su vinculación). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Product p join fetch p.category where p.id = :id")
    java.util.Optional<Product> lockById(@Param("id") Long id);

    /** Productos vinculados a un artículo de inventario, por nombre. */
    @Query("select p from Product p where p.inventoryItemId is not null order by lower(p.name), p.id")
    List<Product> findLinked();

    long countByInventoryItemId(Long inventoryItemId);

    /** Productos publicados (activos, de categorías activas) con su categoría, en el orden de la carta. */
    @Query("""
            select p from Product p join fetch p.category c
            where p.active = true and c.active = true
            order by c.position, c.id, lower(p.name), p.id
            """)
    List<Product> findPublished();

    /** Productos de una carta con receta, por nombre. */
    @Query("select p from Product p where p.stockMode = co.mongui.gestion.menu.domain.StockMode.RECIPE order by lower(p.name), p.id")
    List<Product> findWithRecipe();

    /** Cuántos productos del menú usan cada artículo: pares (id del artículo, cantidad). */
    @Query("select p.inventoryItemId, count(p) from Product p where p.inventoryItemId is not null group by p.inventoryItemId")
    List<Object[]> countLinkedByItem();

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);

    /**
     * Productos en el orden de la carta (categoría, luego nombre). Los filtros se activan con banderas para no
     * depender de parámetros nulos tipados. {@code visibleOnly} deja solo productos activos de categorías activas.
     */
    @Query("""
            select p from Product p join fetch p.category c
            where (:filterActive = false or p.active = :active)
              and (:byCategory = false or c.id = :categoryId)
              and (:visibleOnly = false or (p.active = true and c.active = true))
            order by c.position, c.id, lower(p.name), p.id
            """)
    List<Product> search(@Param("filterActive") boolean filterActive, @Param("active") boolean active,
            @Param("byCategory") boolean byCategory, @Param("categoryId") long categoryId,
            @Param("visibleOnly") boolean visibleOnly);
}
