package co.mongui.gestion.tables.api;

import co.mongui.gestion.tables.application.TableService;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Cuerpos de /tables. */
final class TableRequests {

    private TableRequests() {
    }

    /** POST /tables. */
    record Create(
            @NotNull(message = "El número de mesa es obligatorio.")
            @Min(value = 1, message = "El número de mesa debe ser mayor que 0.")
            @Max(value = TableService.MAX_NUMBER, message = "El número de mesa es demasiado alto.") Integer number,
            @NotNull(message = "La capacidad es obligatoria.")
            @Min(value = 1, message = "La capacidad debe ser mayor que 0.")
            @Max(value = TableService.MAX_CAPACITY, message = "La capacidad es demasiado alta.") Integer capacity) {
    }

    /** PATCH /tables/{id}. */
    record Capacity(
            @NotNull(message = "La capacidad es obligatoria.")
            @Min(value = 1, message = "La capacidad debe ser mayor que 0.")
            @Max(value = TableService.MAX_CAPACITY, message = "La capacidad es demasiado alta.") Integer capacity) {
    }

    /** PATCH /tables/{id}/active. */
    record Active(@NotNull(message = "Indica si la mesa queda activa.") Boolean active) {
    }

    /** POST /tables/resolve: el contenido del QR, o bien el número y el PIN (exactamente una de las dos formas). */
    record Resolve(
            @Size(max = 80, message = "El código QR no es válido.") String qr,
            @Min(value = 1, message = "El número de mesa no es válido.")
            @Max(value = TableService.MAX_NUMBER, message = "El número de mesa no es válido.") Integer number,
            @Pattern(regexp = "\\d{4}", message = "El PIN tiene 4 dígitos.") String pin) {

        @AssertTrue(message = "Envía el código QR, o bien el número de mesa y el PIN.")
        boolean isOneForm() {
            boolean hasQr = qr != null && !qr.isBlank();
            boolean hasPair = number != null && pin != null;
            boolean hasPartial = (number != null) != (pin != null);
            return !hasPartial && (hasQr != hasPair);
        }
    }
}
