package co.mongui.gestion.menu.api;

import java.util.List;

import co.mongui.gestion.menu.application.ProductService;
import co.mongui.gestion.menu.domain.ProductKind;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Cuerpos de /products. */
final class ProductRequests {

    private ProductRequests() {
    }

    /** POST /products y PATCH /products/{id}. El precio es un entero en COP. */
    record Save(
            @NotBlank(message = "El nombre del producto es obligatorio.")
            @Size(max = ProductService.MAX_NAME, message = "El nombre admite máximo 60 caracteres.") String name,
            @Size(max = ProductService.MAX_DESCRIPTION,
                    message = "La descripción admite máximo 120 caracteres.") String description,
            @NotNull(message = "Selecciona la categoría.") Long categoryId,
            @NotNull(message = "El precio es obligatorio.")
            @Min(value = 1, message = "El precio debe ser mayor que 0.")
            @Max(value = ProductService.MAX_PRICE, message = "El precio es demasiado alto.") Long price,
            @NotNull(message = "Selecciona el tipo de producto.") ProductKind kind,
            /** Grupos de opciones en orden; nulo = no cambiar (en la creación, ninguno). */
            List<Long> optionGroupIds) {
    }

    /** PATCH /products/{id}/active. */
    record Active(@NotNull(message = "Indica si el producto está en la carta.") Boolean active) {
    }
}
