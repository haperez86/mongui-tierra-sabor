package co.mongui.gestion.notifications.domain;

/** Tipo de notificación: un plato listo ({@code ITEM_READY}) o el resumen de una comanda completa (E6-6). */
public enum NotificationKind {
    ITEM_READY,
    COMMAND_COMPLETE
}
