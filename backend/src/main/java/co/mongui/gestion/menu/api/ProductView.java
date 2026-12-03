package co.mongui.gestion.menu.api;

/** Lo que devuelve la API de productos: {@link ProductResponse} (con precio) o {@link KitchenProductResponse}. */
public sealed interface ProductView permits ProductResponse, KitchenProductResponse {
}
