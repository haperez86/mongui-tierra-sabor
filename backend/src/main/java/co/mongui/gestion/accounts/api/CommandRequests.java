package co.mongui.gestion.accounts.api;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

/** Cuerpos de las solicitudes de comandas. */
final class CommandRequests {

    private CommandRequests() {
    }

    /** Comanda: al menos un plato. La observación se valida en el servicio ({@code 400 NOTE_TOO_LONG}). */
    record Send(@NotEmpty @Valid List<Line> items) {
    }

    /**
     * Un plato: producto, cantidad entera de 1 en adelante, observación opcional y opciones elegidas (ids de opción,
     * opcional; se validan en el servicio: {@code OPTION_REQUIRED}, {@code OPTION_INVALID}, {@code OPTION_SOLD_OUT}).
     */
    record Line(@NotNull Long productId, @NotNull @Min(1) Integer quantity, String note, List<Long> optionIds) {
    }
}
