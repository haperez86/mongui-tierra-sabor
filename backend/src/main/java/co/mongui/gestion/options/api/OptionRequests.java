package co.mongui.gestion.options.api;

import java.math.BigDecimal;
import java.util.List;

import co.mongui.gestion.options.domain.OptionChoice;
import co.mongui.gestion.options.domain.OptionGroup;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Request bodies of /option-groups and /option-choices. */
final class OptionRequests {

    private OptionRequests() {
    }

    /** POST/PUT /option-groups. */
    record Group(
            @NotBlank(message = "El nombre del grupo es obligatorio.")
            @Size(max = OptionGroup.MAX_NAME, message = "El nombre admite máximo 60 caracteres.") String name,
            @NotNull(message = "Indica si el grupo es obligatorio.") Boolean required,
            @NotNull(message = "Indica si se elige una o varias opciones.") Boolean multiple,
            @Min(value = 0, message = "El mínimo no puede ser negativo.") Integer minSelect,
            @Min(value = 1, message = "El máximo debe ser al menos 1.") Integer maxSelect) {
    }

    /** POST /option-groups/{id}/choices and PUT /option-choices/{id}. */
    record Choice(
            @NotBlank(message = "El nombre de la opción es obligatorio.")
            @Size(max = OptionChoice.MAX_NAME, message = "El nombre admite máximo 60 caracteres.") String name,
            @NotNull(message = "El precio adicional es obligatorio (puede ser 0).")
            @Min(value = 0, message = "El precio adicional no puede ser negativo.")
            @Max(value = OptionChoice.MAX_EXTRA_PRICE, message = "El precio adicional es demasiado alto.") Long extraPrice,
            Long inventoryItemId, BigDecimal unitsPerSale) {
    }

    record Active(@NotNull(message = "Indica si está activo.") Boolean active) {
    }

    record Available(@NotNull(message = "Indica si está disponible.") Boolean available) {
    }

    record Order(@NotNull(message = "Indica el orden.") List<Long> ids) {
    }
}
