package co.mongui.gestion.accounts.domain;

/** Estado de una cuenta. {@code CLOSED} lo alcanza el cobro (Fase 6 en adelante): en la Fase 5 nadie cierra cuentas. */
public enum AccountStatus {
    OPEN,
    PAYMENT_REQUESTED,
    CLOSED
}
