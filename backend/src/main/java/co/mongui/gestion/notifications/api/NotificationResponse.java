package co.mongui.gestion.notifications.api;

import java.time.Instant;

import co.mongui.gestion.notifications.application.NotificationService;

/** Notificación pendiente del mesero, con lo que mostraba la alerta. */
record NotificationResponse(Long id, String kind, String status, Long eventSeq, Long itemId, Long commandId,
        Long accountId, int table, String product, int quantity, String note, Instant readyAt, Instant createdAt) {

    static NotificationResponse from(NotificationService.View view) {
        var d = view.data();
        return new NotificationResponse(view.id(), view.kind(), view.status(), view.eventSeq(), d.itemId(),
                d.commandId(), d.accountId(), d.table(), d.product(), d.quantity(), d.note(), d.readyAt(),
                view.createdAt());
    }
}
