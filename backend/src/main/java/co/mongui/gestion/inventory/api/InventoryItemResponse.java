package co.mongui.gestion.inventory.api;

import java.math.BigDecimal;
import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.inventory.application.InventoryService;

/**
 * Artículo de inventario con su existencia (en la unidad base), su mínimo, si está bajo él ({@code lowLevel}: LOW,
 * OUT o nulo) y cuántos productos del menú lo usan. Solo lo recibe el administrador.
 */
public record InventoryItemResponse(Long id, String name, String itemType, String unitType, String unit,
        boolean active, BigDecimal quantityOnHand, BigDecimal minStock, String lowLevel, long linkedProductCount) {

    public static InventoryItemResponse from(InventoryService.ItemView view) {
        var item = view.item();
        return new InventoryItemResponse(item.getId(), item.getName(), item.getItemType().name(),
                item.getUnitType().name(), item.getUnit(), item.isActive(),
                UnitConversion.normalized(item.getQuantityOnHand()),
                item.getMinStock() == null ? null : UnitConversion.normalized(item.getMinStock()), item.lowLevel(), view.linkedProducts());
    }
}
