package co.mongui.gestion.inventory.domain;

/**
 * Tipo de movimiento manual. {@code SALE} y {@code SALE_REVERSAL} (descuento automático por comanda) no existen
 * todavía: llegan con los pedidos.
 */
public enum MovementType {
    ENTRY,
    EXIT,
    ADJUSTMENT
}
