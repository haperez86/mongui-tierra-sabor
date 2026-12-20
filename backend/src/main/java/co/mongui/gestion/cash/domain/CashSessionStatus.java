package co.mongui.gestion.cash.domain;

/** Estado del turno de caja. Solo puede haber uno {@code OPEN} a la vez. */
public enum CashSessionStatus {
    OPEN,
    CLOSED,
    /** Caja anulada por el administrador: no cuenta como turno ni bloquea abrir una nueva. */
    VOIDED
}
