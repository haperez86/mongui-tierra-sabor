package co.mongui.gestion.cash.api;

import java.util.List;

import co.mongui.gestion.cash.domain.CashMovementType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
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

    /**
     * Conteo por denominación, observaciones opcionales (máximo 500 caracteres, validado en el servicio) y, si se
     * envía, el valor verificado por medio electrónico ({@code null}: no se tocan los ya guardados; lista vacía: se
     * borran). Los números inválidos (negativos, decimales, texto, infinitos) los rechaza el contrato antes del servicio.
     */
    record Count(@NotNull @Size(max = 11) @Valid List<Line> counts, String observations,
            @Size(max = 20) @Valid List<MethodReport> methodReports) {
    }

    static final int QUANTITY_MAX = 999_999_999;

    record Line(@NotNull @Positive Integer denomination, @NotNull @Min(0) @Max(QUANTITY_MAX) Integer quantity) {
    }

    /** Valor verificado de un medio electrónico: pesos enteros de 0 en adelante, el mismo tope de los pagos. */
    record MethodReport(@NotBlank @Size(max = 30) String methodCode, @NotNull @Min(0) @Max(AMOUNT_MAX) Long reportedAmount) {
    }
}
