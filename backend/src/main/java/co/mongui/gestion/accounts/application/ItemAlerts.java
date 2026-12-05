package co.mongui.gestion.accounts.application;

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

    /** El plato pasó a {@code READY}: crea una notificación para el responsable de la cuenta (una por plato). */
    Created itemReady(CommandItem item, long accountId);

    /** El plato pasó a {@code DELIVERED}: su notificación pasa a {@code ATTENDED} (CA-10). */
    void itemDelivered(long itemId);
}
