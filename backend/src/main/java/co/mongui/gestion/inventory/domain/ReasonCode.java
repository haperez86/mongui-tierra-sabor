package co.mongui.gestion.inventory.domain;

/** Motivo de un movimiento (catálogo controlado), independiente de su tipo; el detalle libre va en {@code reason}. */
public enum ReasonCode {
    PURCHASE,
    WASTE,
    OTHER;

    /** Combinaciones permitidas: entrada con compra u otro, salida con desperdicio u otro, ajuste solo con otro. */
    public boolean allowedFor(MovementType type) {
        return switch (type) {
            case ENTRY -> this == PURCHASE || this == OTHER;
            case EXIT -> this == WASTE || this == OTHER;
            case ADJUSTMENT -> this == OTHER;
            case SALE, SALE_REVERSAL -> this == OTHER;
        };
    }
}
