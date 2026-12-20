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
     * Se liberó una mesa ({@code table.released}): la cuenta quedó {@code CANCELLED} y la mesa libre. Lo reciben
     * administrador, cajero y meseros: las pantallas de mesas se refrescan y la app del mesero vinculado
     * ({@code waiterId}) retira la mesa.
     */
    void tableReleased(long tableId, int tableNumber, long accountId, long waiterId);

    /** Se anuló una cuenta cobrada ({@code account.voided}): la mesa y los totales cambian; lo reciben ADMIN, CASHIER y WAITER. */
    void accountVoided(long accountId, long tableId);

    /** Se anuló una caja ({@code cash.voided}): lo reciben ADMIN y CASHIER, que ya no ven turno abierto. */
    void cashSessionVoided(long cashSessionId);

    /** Se reiniciaron los datos operativos ({@code data.reset}): todos los roles recargan sus pantallas. */
    void dataReset();

    /**
     * Un plato cambió de estado, o su alerta pasó a {@code RECEIVED}: {@code kds.item.updated}, para sincronizar los
     * tableros. {@code alert} (puede ser nulo) es el estado de la alerta de un plato {@code READY} (E6-5).
     */
    void itemUpdated(long itemId, ItemStatus status, ItemAlerts.AlertState alert);
}
