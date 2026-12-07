package co.mongui.gestion.purchasing.infrastructure;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.purchasing.domain.PurchaseLine;

public interface PurchaseLineRepository extends JpaRepository<PurchaseLine, Long> {

    List<PurchaseLine> findByPurchaseIdOrderByLineNumber(long purchaseId);

    /** Para recibir: por artículo, así dos recepciones simultáneas bloquean los artículos siempre en el mismo orden. */
    List<PurchaseLine> findByPurchaseIdOrderByInventoryItemId(long purchaseId);

    /** Reemplazo de las líneas de un borrador: se borran antes de insertar las nuevas (las claves únicas son por compra). */
    @Modifying(flushAutomatically = true)
    @Query("delete from PurchaseLine l where l.purchaseId = :purchaseId")
    void deleteByPurchaseId(@Param("purchaseId") long purchaseId);

    /** Número de líneas por compra, en una sola consulta para toda la página del listado. */
    @Query("select l.purchaseId, count(l) from PurchaseLine l where l.purchaseId in :ids group by l.purchaseId")
    List<Object[]> countByPurchaseIds(@Param("ids") Collection<Long> ids);
}
