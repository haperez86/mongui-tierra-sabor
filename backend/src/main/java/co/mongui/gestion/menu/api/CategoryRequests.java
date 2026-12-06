package co.mongui.gestion.menu.api;

import co.mongui.gestion.menu.application.CategoryService;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Cuerpos de /categories. */
final class CategoryRequests {

    private CategoryRequests() {
    }

    /** POST /categories y PATCH /categories/{id}. */
    record Save(
            @NotBlank(message = "El nombre de la categoría es obligatorio.")
            @Size(max = CategoryService.MAX_NAME, message = "El nombre admite máximo 40 caracteres.") String name,
            @Size(max = CategoryService.MAX_DESCRIPTION,
                    message = "La descripción admite máximo 120 caracteres.") String description) {
    }

    /** PATCH /categories/{id}/active. */
    record Active(@NotNull(message = "Indica si la categoría queda activa.") Boolean active) {
    }

    /** POST /categories/{id}/move. */
    record Move(@NotNull(message = "Indica la dirección: UP o DOWN.") CategoryService.Direction direction) {
    }
}
