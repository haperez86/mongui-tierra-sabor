package co.mongui.gestion.notifications.domain;

/** Tipo de notificación. {@code COMMAND_COMPLETE} (resumen de comanda, E6-6) no se genera en esta fase. */
public enum NotificationKind {
    ITEM_READY,
    COMMAND_COMPLETE
}
