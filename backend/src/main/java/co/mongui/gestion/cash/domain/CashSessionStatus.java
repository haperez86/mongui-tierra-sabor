package co.mongui.gestion.cash.domain;

/** Estado del turno de caja. Solo puede haber uno {@code OPEN} a la vez. */
public enum CashSessionStatus {
    OPEN,
    CLOSED
}
