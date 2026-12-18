package co.mongui.gestion.accounts.api;

import java.time.Instant;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import co.mongui.gestion.accounts.application.KitchenBoardService;

/** Tablero de cocina. No hay ningún campo de precio: cocina no los ve (CA-15). */
public record KitchenBoardResponse(Instant serverTime, List<Ticket> tickets) {

    /** Una comanda: mesa, número de comanda, hora de envío y sus platos de cocina vivos. */
    public record Ticket(Long commandId, int sequence, int table, Instant sentAt, List<Item> items) {
    }

    /** Alerta de un plato {@code READY} (E6-5): estado ({@code CREATED}/{@code RECEIVED}) y mesero responsable. */
    public record Alert(String status, String recipient) {
    }

    /** Opción elegida, sin recargo: cocina no ve precios (CA-15). */
    public record Option(String groupName, String name) {
    }

    /** {@code alert} se omite cuando el plato no está {@code READY} o no tiene notificación. */
    public record Item(Long id, String product, int quantity, String note, String status, Instant readyAt,
            @JsonInclude(JsonInclude.Include.NON_NULL) Alert alert, List<Option> options) {
    }

    static KitchenBoardResponse from(KitchenBoardService.Board board) {
        return new KitchenBoardResponse(board.serverTime(), board.tickets().stream()
                .map(t -> new Ticket(t.commandId(), t.sequence(), t.table(), t.sentAt(), t.items().stream()
                        .map(r -> new Item(r.row().itemId(), r.row().product(), r.row().quantity(), r.row().note(),
                                r.row().status().name(), r.row().readyAt(),
                                r.alert() == null ? null : new Alert(r.alert().status(), r.alert().recipient()),
                                r.options().stream().map(o -> new Option(o.groupName(), o.name())).toList()))
                        .toList()))
                .toList());
    }
}
