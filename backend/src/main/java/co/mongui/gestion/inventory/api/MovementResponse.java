package co.mongui.gestion.inventory.api;

import java.time.Instant;

import co.mongui.gestion.inventory.application.InventoryService;

/** Movimiento del historial: cantidad con signo, existencia resultante, motivo, quién y cuándo. */
public record MovementResponse(Long id, Long itemId, String itemName, String type, long quantityChange,
        long quantityAfter, String reason, Long userId, String userName, Instant createdAt) {

    public static MovementResponse from(InventoryService.MovementView view) {
        var m = view.movement();
        return new MovementResponse(m.getId(), m.getItem().getId(), m.getItem().getName(), m.getType().name(),
                m.getQuantityChange(), m.getQuantityAfter(), m.getReason(), m.getUserId(), view.userName(),
                m.getCreatedAt());
    }
}
