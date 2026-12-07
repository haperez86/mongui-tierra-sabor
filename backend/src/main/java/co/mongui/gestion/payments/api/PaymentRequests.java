package co.mongui.gestion.payments.api;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Cuerpos de las solicitudes de cobro. */
final class PaymentRequests {

    static final long AMOUNT_MAX = 999_999_999_999L;

    private PaymentRequests() {
    }

    /**
     * Cobro: la versión de la cuenta que vio el cajero y las líneas por medio. {@code lines} puede ir vacío solo si la
     * cuenta no tiene platos cobrables (total 0); el servicio lo valida contra el total.
     */
    record Pay(@NotNull Long expectedVersion, @NotNull @Size(max = 10) @Valid List<Line> lines) {
    }

    /**
     * Una línea: medio, monto entero de 1 en adelante y la referencia de esa transacción. La referencia es propia de la
     * línea: obligatoria en Nequi, Daviplata y transferencia, opcional en tarjeta y no admitida en efectivo (lo valida
     * el servicio, que conoce los medios).
     */
    record Line(@NotBlank @Size(max = 30) String method, @NotNull @Min(1) @Max(AMOUNT_MAX) Long amount,
            @Size(max = 60) String reference) {
    }
}
