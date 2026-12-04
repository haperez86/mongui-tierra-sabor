package co.mongui.gestion.menu.domain;

/**
 * Cómo controla el inventario un producto del menú. Es independiente de {@link ProductKind} (el tipo de venta).
 * {@code NONE}: no controlado. {@code ITEM}: descuenta un artículo con una cantidad configurable. {@code RECIPE}:
 * descuenta los ingredientes de una receta. Un producto tiene un solo modo.
 */
public enum StockMode {
    NONE,
    ITEM,
    RECIPE
}
