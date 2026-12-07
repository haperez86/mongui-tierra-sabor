package co.mongui.gestion.purchasing.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import co.mongui.gestion.inventory.domain.InputUnit;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/** Cuerpos de las peticiones de compras. */
final class PurchaseRequests {

    private PurchaseRequests() {
    }

    /** Encabezado y líneas de un borrador (alta o reemplazo completo). */
    record Save(
            @NotNull(message = "Selecciona el proveedor.") Long supplierId,
            @NotNull(message = "La fecha de la compra es obligatoria.") LocalDate date,
            @Size(max = 40, message = "El documento admite máximo 40 caracteres.") String documentNumber,
            @Size(max = 300, message = "Las observaciones admiten máximo 300 caracteres.") String notes,
            @NotEmpty(message = "La compra necesita al menos una línea.")
            @Size(max = 100, message = "La compra admite máximo 100 líneas.") List<@Valid Line> lines) {
    }

    /** Cantidad en una unidad ({@code unit}) o en presentaciones ({@code presentationId}), nunca las dos. */
    record Line(
            @NotNull(message = "Cada línea necesita un artículo.") Long inventoryItemId,
            @NotNull(message = "La cantidad es obligatoria.")
            @Positive(message = "La cantidad debe ser mayor que 0.") BigDecimal quantity,
            InputUnit unit,
            Long presentationId,
            @NotNull(message = "El costo unitario es obligatorio.")
            @Positive(message = "El costo unitario debe ser mayor que 0.")
            @Max(value = 100_000_000, message = "El costo unitario es demasiado grande.") Long unitCost) {
    }
}
