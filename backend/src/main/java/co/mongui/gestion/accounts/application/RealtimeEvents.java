package co.mongui.gestion.accounts.application;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;

/**
 * Puerto de los eventos de cocina por el canal SSE (docs/06 §7.2). Lo implementa el módulo de notificaciones, que los
 * entrega solo después de confirmada la transacción: si esta se revierte, nadie recibe nada.
 */
public interface RealtimeEvents {

    /** Una comanda con platos de cocina llegó: {@code kds.command.created} (sin precios). */
    void commandCreated(long commandId, int sequence, Instant sentAt, long tableId, List<CommandItem> kitchenItems);

    /**
     * Un plato se canceló: {@code kds.item.cancelled} a cocina y al mesero responsable de la cuenta ({@code waiterId}),
     * que retira el plato de "Listos" y su alerta sin recargar (Q5).
     */
    void itemCancelled(long itemId, long tableId, long waiterId);

    /**
     * Un plato cambió de estado, o su alerta pasó a {@code RECEIVED}: {@code kds.item.updated}, para sincronizar los
     * tableros. {@code alert} (puede ser nulo) es el estado de la alerta de un plato {@code READY} (E6-5).
     */
    void itemUpdated(long itemId, ItemStatus status, ItemAlerts.AlertState alert);
}
