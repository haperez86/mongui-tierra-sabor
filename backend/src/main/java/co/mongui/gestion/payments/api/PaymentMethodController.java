package co.mongui.gestion.payments.api;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;

/** Medios de pago activos, de solo lectura (su administración es E7-7, fuera de E7 mínimo). */
@RestController
@RequestMapping("/api/v1/payment-methods")
class PaymentMethodController {

    /** {@code isCash} se nombra explícito: un boolean con prefijo {@code is} es ambiguo para el serializador. */
    record MethodResponse(String code, String name, @JsonProperty("isCash") boolean isCash) {
    }

    private final PaymentMethodRepository methods;

    PaymentMethodController(PaymentMethodRepository methods) {
        this.methods = methods;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('CASHIER', 'ADMIN')")
    List<MethodResponse> list() {
        return methods.findByActiveTrueOrderBySortOrderAscCodeAsc().stream()
                .map(m -> new MethodResponse(m.getCode(), m.getName(), m.isCash())).toList();
    }
}
