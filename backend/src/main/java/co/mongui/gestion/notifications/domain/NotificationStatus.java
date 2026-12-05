package co.mongui.gestion.notifications.domain;

/** {@code CREATED → RECEIVED → ATTENDED}. El descarte visual del banner es solo de la interfaz. */
public enum NotificationStatus {
    CREATED,
    RECEIVED,
    ATTENDED
}
