package co.mongui.gestion.accounts.application;

/**
 * Evento interno: se canceló un plato. Se publica dentro de la transacción de la cancelación (si esta se revierte,
 * nadie lo recibe) y sin infraestructura de mensajería. En la Fase 5 no tiene suscriptor: lo usará la reposición de
 * inventario de la Fase 4B, que lee los movimientos originales del plato (no la receta actual).
 */
public record ItemCancelledEvent(long commandItemId, long commandId, long accountId) {
}
