package co.mongui.gestion.inventory.infrastructure;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.inventory.domain.RecipeLine;

public interface RecipeLineRepository extends JpaRepository<RecipeLine, Long> {

    @Query("select l from RecipeLine l where l.productId = :productId order by l.position, l.id")
    List<RecipeLine> findByProduct(@Param("productId") Long productId);

    @Query("select l from RecipeLine l where l.productId in :productIds order by l.productId, l.position, l.id")
    List<RecipeLine> findByProducts(@Param("productIds") Collection<Long> productIds);

    boolean existsByInventoryItemId(Long inventoryItemId);

    /** Borra de inmediato las líneas de un producto (el servicio ya tiene su fila bloqueada). */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from RecipeLine l where l.productId = :productId")
    int deleteByProduct(@Param("productId") Long productId);

    /** Cuántas líneas tiene cada producto con receta: pares (id del producto, cantidad). */
    @Query("select l.productId, count(l) from RecipeLine l group by l.productId")
    List<Object[]> countByProduct();
}
