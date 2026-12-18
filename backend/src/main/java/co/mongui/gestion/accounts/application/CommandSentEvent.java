package co.mongui.gestion.accounts.application;

import java.util.List;

/**
 * Evento interno: se envió una comanda. Se publica dentro de la transacción del envío (si esta se revierte, nadie lo
 * recibe) y sin infraestructura de mensajería. En la Fase 5 no tiene suscriptor: lo usará el descuento de inventario
 * de la Fase 4B, que deberá respetar el orden de bloqueos (cuenta, producto, artículos por id ascendente).
 */
public record CommandSentEvent(long commandId, long accountId, List<Item> items) {

    /** Plato enviado: lo mínimo que necesita quien consuma el evento, con las opciones elegidas (congeladas). */
    public record Item(long commandItemId, long productId, int quantity,
            List<co.mongui.gestion.options.application.OptionViews.ItemOptionView> options) {

        public Item(long commandItemId, long productId, int quantity) {
            this(commandItemId, productId, quantity, List.of());
        }
    }
}
