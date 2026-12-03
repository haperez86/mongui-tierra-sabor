package co.mongui.gestion.menu.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.menu.domain.Product;

public interface ProductRepository extends JpaRepository<Product, Long> {

    /** Producto con su categoría ya cargada: las respuestas la leen fuera de la transacción. */
    @Query("select p from Product p join fetch p.category where p.id = :id")
    java.util.Optional<Product> findDetailed(@Param("id") Long id);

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
