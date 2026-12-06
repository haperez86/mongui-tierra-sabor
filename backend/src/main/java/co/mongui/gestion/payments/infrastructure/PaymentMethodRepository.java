package co.mongui.gestion.payments.infrastructure;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import co.mongui.gestion.payments.domain.PaymentMethod;

public interface PaymentMethodRepository extends JpaRepository<PaymentMethod, String> {

    /** Medios con esos códigos, activos o no (el servicio rechaza los inactivos). */
    List<PaymentMethod> findByCodeIn(Collection<String> codes);

    /** Medios activos en su orden de presentación. */
    List<PaymentMethod> findByActiveTrueOrderBySortOrderAscCodeAsc();
}
