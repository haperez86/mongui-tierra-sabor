package co.mongui.gestion.accounts.domain;

/**
 * Estado de una cuenta. {@code CLOSED} lo alcanza el cobro. {@code CANCELLED} lo alcanza la liberación de la mesa
 * (sin cobro, con auditoría): como {@code CLOSED}, es terminal y deja la mesa libre.
 */
public enum AccountStatus {
    OPEN,
    PAYMENT_REQUESTED,
    CLOSED,
    CANCELLED,
    /** Cuenta cobrada que el administrador anuló: terminal, deja la mesa libre y su pago ya no cuenta. */
    VOIDED
}
