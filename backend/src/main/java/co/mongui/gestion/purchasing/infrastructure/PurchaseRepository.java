package co.mongui.gestion.purchasing.infrastructure;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.purchasing.domain.Purchase;
import co.mongui.gestion.purchasing.domain.PurchaseStatus;
import jakarta.persistence.LockModeType;

public interface PurchaseRepository extends JpaRepository<Purchase, Long>, JpaSpecificationExecutor<Purchase> {

    /**
     * Bloquea la fila de la compra ({@code SELECT ... FOR UPDATE}): dos recepciones (o una recepción y una edición) de la
     * misma compra se ejecutan una tras otra, y la segunda ve el estado que dejó la primera.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Purchase p where p.id = :id")
    Optional<Purchase> lockById(@Param("id") Long id);

    /** El mismo documento de un proveedor, en otra compra no cancelada. {@code id} 0 en un alta. */
    boolean existsBySupplierIdAndDocumentNumberIgnoreCaseAndStatusNotAndIdNot(long supplierId, String documentNumber,
            PurchaseStatus status, Long id);
}
