package co.mongui.gestion.inventory.domain;

/**
 * Tipo de movimiento. ENTRY, EXIT y ADJUSTMENT son manuales; SALE y SALE_REVERSAL (descuento y reposición por
 * comanda, 4B) los registra solo el sistema y siempre llevan el plato de la comanda.
 */
public enum MovementType {
    ENTRY,
    EXIT,
    ADJUSTMENT,
    SALE,
    SALE_REVERSAL;

    /** Los movimientos de venta no se registran a mano. */
    public boolean isSystem() {
        return this == SALE || this == SALE_REVERSAL;
    }
}
