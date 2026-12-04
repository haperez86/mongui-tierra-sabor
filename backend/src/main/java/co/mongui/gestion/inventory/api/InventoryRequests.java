package co.mongui.gestion.inventory.api;

import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.inventory.domain.UnitType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Cuerpos de /inventory. Las reglas de nombre, cantidad y motivo las aplica el servicio (422). */
final class InventoryRequests {

    private InventoryRequests() {
    }

    /**
     * POST /inventory/items y PATCH /inventory/items/{id}. {@code unit} es obligatoria solo con unidad base UNIT; con
     * GRAM o MILLILITER se ignora y la etiqueta es fija (g, ml).
     */
    record Item(
            @NotNull(message = "El nombre es obligatorio.")
            @Size(max = InventoryService.MAX_NAME, message = "El nombre admite máximo 60 caracteres.") String name,
            @NotNull(message = "Selecciona el tipo de artículo.") ItemType itemType,
            @NotNull(message = "Selecciona la unidad base.") UnitType unitType,
            @Size(max = InventoryService.MAX_UNIT, message = "La unidad admite máximo 20 caracteres.") String unit) {
    }

    /** PATCH /inventory/items/{id}/active. */
    record Active(@NotNull(message = "Indica si el artículo está activo.") Boolean active) {
    }

    /** POST /inventory/items/{id}/movements. Un tipo fuera de ENTRY, EXIT o ADJUSTMENT se rechaza con 400. */
    record Movement(
            @NotNull(message = "Selecciona el tipo de movimiento.") MovementType type,
            @NotNull(message = "La cantidad es obligatoria.") Long quantity,
            @Size(max = InventoryService.MAX_REASON, message = "El motivo admite máximo 120 caracteres.") String reason) {
    }

    /** PUT /inventory/product-links/{productId}. */
    record Link(
            @NotNull(message = "Selecciona el artículo de inventario.") Long inventoryItemId,
            @NotNull(message = "Indica cuántas unidades se descuentan por venta.") Integer unitsPerSale) {
    }
}
