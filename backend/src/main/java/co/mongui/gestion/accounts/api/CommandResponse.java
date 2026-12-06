package co.mongui.gestion.accounts.api;

import java.util.List;

import co.mongui.gestion.accounts.application.CommandService;

/** Comanda creada: número, versión de la cuenta resultante y estado inicial de cada plato, en el orden enviado. */
public record CommandResponse(long id, int sequence, long accountVersion, List<Item> items) {

    public record Item(long id, String status) {
    }

    static CommandResponse from(CommandService.Sent sent) {
        return new CommandResponse(sent.commandId(), sent.sequence(), sent.accountVersion(),
                sent.items().stream().map(i -> new Item(i.id(), i.status())).toList());
    }
}
