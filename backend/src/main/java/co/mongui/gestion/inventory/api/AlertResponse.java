package co.mongui.gestion.inventory.api;

import java.math.BigDecimal;
import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.inventory.domain.InventoryItem;

/** Artículo activo agotado (OUT) o en su mínimo o por debajo (LOW). */
public record AlertResponse(Long itemId, String name, String unitType, String unit, BigDecimal quantityOnHand,
        BigDecimal minStock, String level) {

    public static AlertResponse from(InventoryItem item) {
        return new AlertResponse(item.getId(), item.getName(), item.getUnitType().name(), item.getUnit(),
                UnitConversion.normalized(item.getQuantityOnHand()), UnitConversion.normalized(item.getMinStock()), item.lowLevel());
    }
}
