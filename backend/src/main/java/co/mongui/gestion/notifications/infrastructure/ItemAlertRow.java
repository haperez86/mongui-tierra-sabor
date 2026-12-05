package co.mongui.gestion.notifications.infrastructure;

import co.mongui.gestion.notifications.domain.NotificationStatus;

/** Alerta vigente de un plato listo y nombre del mesero responsable, para el tablero de cocina (E6-5). */
public record ItemAlertRow(Long itemId, NotificationStatus status, String recipient) {
}
