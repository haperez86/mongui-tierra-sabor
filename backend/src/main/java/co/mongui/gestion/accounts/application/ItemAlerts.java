package co.mongui.gestion.accounts.application;

import java.util.Collection;
import java.util.Map;

import co.mongui.gestion.accounts.domain.CommandItem;

/**
 * Puerto de las alertas de plato listo (E6-1). Lo implementa el módulo de notificaciones; las cuentas solo lo invocan
 * dentro de la transacción del cambio de estado, así la notificación y el estado del plato se confirman o se revierten
 * juntos (RN-05).
 */
public interface ItemAlerts {

    /** Notificación creada para el mesero responsable: lo que devuelve {@code PATCH /items/{id}/status}. */
    record Created(long id, String status, long eventSeq, String recipient) {
    }

    /** Estado de la alerta de un plato listo para cocina (E6-5): {@code CREATED} o {@code RECEIVED} y el mesero responsable. */
    record AlertState(String status, String recipient) {
    }

    /** El plato pasó a {@code READY}: crea una notificación para el responsable de la cuenta (una por plato). */
    Created itemReady(CommandItem item, long accountId);

    /** El plato pasó a {@code DELIVERED}: su notificación pasa a {@code ATTENDED} (CA-10). */
    void itemDelivered(long itemId);

    /**
     * Un plato de la comanda pasó a {@code READY} o {@code DELIVERED}, o se canceló: evalúa el resumen "comanda
     * completa" (E6-6, RN-06). Bloquea la comanda, así que va dentro de la transacción del cambio.
     */
    void commandProgress(long commandId, long accountId);

    /**
     * Alerta vigente de cada plato dado ({@code CREATED} o {@code RECEIVED}); los que no tienen alerta (venta directa,
     * atendidos) no aparecen. Lee la base de datos: es lo que permite al tablero recuperarse si se pierde un evento.
     */
    Map<Long, AlertState> alertStates(Collection<Long> itemIds);
}
