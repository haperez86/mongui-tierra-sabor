package co.mongui.gestion.cash.api;

import java.util.List;

import co.mongui.gestion.cash.domain.CashMovementType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Cuerpos de las solicitudes de caja. Importes en pesos enteros. */
final class CashRequests {

    static final long AMOUNT_MAX = 999_999_999_999L;

    private CashRequests() {
    }

    /** Apertura: base inicial de 0 en adelante. */
    record Open(@NotNull @Min(0) @Max(AMOUNT_MAX) Long openingAmount) {
    }

    /** Ingreso o egreso con concepto; el concepto se valida en el servicio (1 a 120 caracteres). */
    record Movement(@NotNull CashMovementType type, @NotNull @Min(1) @Max(AMOUNT_MAX) Long amount, String reason) {
    }

    /** Conteo por denominación y observaciones opcionales (máximo 500 caracteres, validado en el servicio). */
    record Count(@NotNull @Size(max = 11) @Valid List<Line> counts, String observations) {
    }

    record Line(@NotNull Integer denomination, @NotNull Integer quantity) {
    }
}
