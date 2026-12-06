package co.mongui.gestion.inventory.api;

import co.mongui.gestion.inventory.domain.InventoryItem;

/** Artículo activo agotado (OUT) o en su mínimo o por debajo (LOW). */
public record AlertResponse(Long itemId, String name, String unitType, String unit, long quantityOnHand,
        long minStock, String level) {

    public static AlertResponse from(InventoryItem item) {
        return new AlertResponse(item.getId(), item.getName(), item.getUnitType().name(), item.getUnit(),
                item.getQuantityOnHand(), item.getMinStock(), item.lowLevel());
    }
}
