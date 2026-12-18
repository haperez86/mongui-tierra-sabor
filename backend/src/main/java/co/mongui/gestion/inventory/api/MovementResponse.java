package co.mongui.gestion.inventory.api;

import java.math.BigDecimal;
import java.time.Instant;

import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.domain.MovementType;

/**
 * Movimiento del historial: cantidad con signo, existencia resultante, motivo (catálogo y texto), lo que el usuario
 * tecleó y quién y cuándo. En un conteo físico (ADJUSTMENT) agrega {@code expectedBefore}, {@code counted} y
 * {@code difference}; en los demás tipos esos tres son nulos. Una entrada por compra recibida agrega la compra, el
 * proveedor y el costo de adquisición (no el precio de venta); en los demás movimientos son nulos.
 */
public record MovementResponse(Long id, Long itemId, String itemName, String type, BigDecimal quantityChange,
        BigDecimal quantityAfter, String reasonCode, String reason, BigDecimal inputQuantity, String inputLabel,
        BigDecimal expectedBefore, BigDecimal counted, BigDecimal difference, Long userId, String userName, Instant createdAt, Long purchaseId, Long supplierId, Long unitCost,
        Long lineCost) {

    public static MovementResponse from(InventoryService.MovementView view) {
        var m = view.movement();
        boolean count = m.getType() == MovementType.ADJUSTMENT;
        return new MovementResponse(m.getId(), m.getItem().getId(), m.getItem().getName(), m.getType().name(),
                UnitConversion.normalized(m.getQuantityChange()), UnitConversion.normalized(m.getQuantityAfter()), m.getReasonCode().name(), m.getReason(),
                m.getInputQuantity(), m.getInputLabel(),
                count ? UnitConversion.normalized(m.getQuantityAfter().subtract(m.getQuantityChange())) : null,
                count ? UnitConversion.normalized(m.getQuantityAfter()) : null, count ? UnitConversion.normalized(m.getQuantityChange()) : null, m.getUserId(),
                view.userName(), m.getCreatedAt(), m.getPurchaseId(), m.getSupplierId(), m.getUnitCost(), m.getLineCost());
    }
}
