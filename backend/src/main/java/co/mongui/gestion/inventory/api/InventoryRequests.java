package co.mongui.gestion.inventory.api;

import java.math.BigDecimal;
import java.util.List;

import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.inventory.domain.ReasonCode;
import co.mongui.gestion.inventory.domain.UnitType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Cuerpos de /inventory. Las reglas de nombre, cantidad, unidad y motivo las aplica el servicio (422); aquí solo
 * se exige lo que hace imposible interpretar el cuerpo (400).
 */
final class InventoryRequests {

    private InventoryRequests() {
    }

    /**
     * POST /inventory/items y PATCH /inventory/items/{id}. {@code unit} es obligatoria solo con unidad base UNIT; con
     * GRAM o MILLILITER se ignora y la etiqueta es fija (g, ml). {@code minStock} (opcional, con su
     * {@code minStockUnit}) fija el mínimo para alertar; PATCH reemplaza el cuerpo entero, así que sin mínimo lo quita.
     */
    record Item(
            @NotNull(message = "El nombre es obligatorio.")
            @Size(max = InventoryService.MAX_NAME, message = "El nombre admite máximo 60 caracteres.") String name,
            @NotNull(message = "Selecciona el tipo de artículo.") ItemType itemType,
            @NotNull(message = "Selecciona la unidad base.") UnitType unitType,
            @Size(max = InventoryService.MAX_UNIT, message = "La unidad admite máximo 20 caracteres.") String unit,
            BigDecimal minStock, InputUnit minStockUnit) {
    }

    /** PATCH /inventory/items/{id}/active. */
    record Active(@NotNull(message = "Indica si el artículo está activo.") Boolean active) {
    }

    /**
     * POST /inventory/items/{id}/movements. Entrada y salida usan {@code quantity} (o el número de presentaciones con
     * {@code presentationId}); el conteo físico (ADJUSTMENT) usa {@code expectedBefore} y {@code counted}. Un tipo
     * fuera de ENTRY, EXIT o ADJUSTMENT, o un motivo desconocido, se rechaza con 400.
     */
    record Movement(
            @NotNull(message = "Selecciona el tipo de movimiento.") MovementType type,
            BigDecimal quantity, BigDecimal expectedBefore, BigDecimal counted, InputUnit unit, Long presentationId,
            @NotNull(message = "Selecciona el motivo del movimiento.") ReasonCode reasonCode,
            @Size(max = InventoryService.MAX_REASON, message = "El motivo admite máximo 120 caracteres.") String reason) {

        InventoryService.MovementCommand toCommand() {
            return new InventoryService.MovementCommand(type, quantity, expectedBefore, counted, unit, presentationId,
                    reasonCode, reason);
        }
    }

    /** POST /inventory/items/{id}/presentations y PUT /inventory/items/{id}/presentations/{pid}. */
    record Presentation(
            @NotNull(message = "El nombre de la presentación es obligatorio.") String name,
            @NotNull(message = "La cantidad que trae la presentación es obligatoria.") BigDecimal quantity,
            InputUnit unit) {
    }

    /** Una línea de PUT /inventory/recipes/{productId}. */
    record RecipeLine(
            @NotNull(message = "Selecciona el artículo del ingrediente.") Long inventoryItemId,
            @NotNull(message = "La cantidad por porción es obligatoria.") BigDecimal quantity, InputUnit unit) {
    }

    /** PUT /inventory/recipes/{productId}: reemplaza la receta completa. */
    record Recipe(@NotNull(message = "La receta necesita ingredientes.") List<@Valid @NotNull RecipeLine> lines) {
    }

    /** PUT /inventory/product-links/{productId}. */
    record Link(
            @NotNull(message = "Selecciona el artículo de inventario.") Long inventoryItemId,
            @NotNull(message = "Indica cuántas unidades se descuentan por venta.") Integer unitsPerSale) {
    }
}
