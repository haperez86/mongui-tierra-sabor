package co.mongui.gestion.notifications.api;

import java.time.Instant;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

import co.mongui.gestion.notifications.application.NotificationService;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;

/**
 * Notificación pendiente del mesero. {@code kind} distingue un plato listo ({@code ITEM_READY}) del resumen de una
 * comanda ({@code COMMAND_COMPLETE}): en este los campos de plato son {@code null} y {@code sequence} (el número de la
 * comanda en la cuenta) identifica el resumen; en el de plato {@code sequence} no se envía.
 */
record NotificationResponse(Long id, String kind, String status, Long eventSeq, Long itemId, Long commandId,
        Long accountId, int table, String product, Integer quantity, String note, Instant readyAt, Instant createdAt,
        @JsonInclude(JsonInclude.Include.NON_NULL) Integer sequence,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<ItemOptionView> options) {

    static NotificationResponse from(NotificationService.View view) {
        var d = view.item();
        if (d != null) {
            return new NotificationResponse(view.id(), view.kind(), view.status(), view.eventSeq(), d.itemId(),
                    d.commandId(), d.accountId(), d.table(), d.product(), d.quantity(), d.note(), d.readyAt(),
                    view.createdAt(), null, d.options());
        }
        var c = view.command();
        return new NotificationResponse(view.id(), view.kind(), view.status(), view.eventSeq(), null, c.commandId(),
                c.accountId(), c.table(), null, null, null, null, view.createdAt(), c.sequence(), null);
    }
}
