package co.mongui.gestion.accounts.domain;

/** Estado de un plato de comanda. Sin retrocesos (DP-03): los estados solo avanzan o pasan a {@code CANCELLED}. */
public enum ItemStatus {
    PENDING,
    IN_PREPARATION,
    READY,
    DELIVERED,
    CANCELLED
}
