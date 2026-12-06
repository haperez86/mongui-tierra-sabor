package co.mongui.gestion.accounts.infrastructure;

import java.time.Instant;

import co.mongui.gestion.accounts.domain.ItemStatus;

/** Plato de cocina con los datos de su comanda y su mesa. No lleva precios: cocina no los ve. */
public record KitchenRow(Long commandId, int sequence, Instant sentAt, int tableNumber, Long itemId, String product,
        int quantity, String note, ItemStatus status, Instant readyAt) {
}
