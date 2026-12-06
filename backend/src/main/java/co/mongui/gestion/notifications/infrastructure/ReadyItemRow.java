package co.mongui.gestion.notifications.infrastructure;

import java.time.Instant;

import co.mongui.gestion.notifications.domain.NotificationStatus;

/** Plato listo de una cuenta del mesero, con su notificación si la tiene (los de venta directa no la tienen, DP-02). */
public record ReadyItemRow(Long itemId, Long commandId, Long accountId, int table, String product, int quantity,
        String note, Instant readyAt, Long notificationId, NotificationStatus notificationStatus) {
}
