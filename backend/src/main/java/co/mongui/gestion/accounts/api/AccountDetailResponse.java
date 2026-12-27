package co.mongui.gestion.accounts.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;

/** Detalle de una cuenta: comandas con sus platos, total cobrable y {@code version}. */
public record AccountDetailResponse(Long id, long ticketNumber, Table table, String status, Long waiterId,
        String waiterName, Instant openedAt, long version, long total, List<CommandResponse> commands, long paid, long balance, boolean partialPaymentsEnabled) {

    public record Table(Long id, int number) {
    }

    public record CommandResponse(Long id, int sequence, Instant sentAt, List<ItemResponse> items) {
    }

    /** {@code unitPrice} ya incluye los recargos de {@code options} (opciones congeladas al enviar). */
    public record ItemResponse(Long id, String product, int quantity, long unitPrice, String note, String status,
            List<ItemOptionView> options) {
    }

    static AccountDetailResponse from(AccountService.Detail d, boolean partialPaymentsEnabled) {
        var v = d.view();
        var a = v.account();
        List<CommandResponse> commands = d.commands().stream()
                .map(c -> new CommandResponse(c.command().getId(), c.command().getSequence(),
                        c.command().getSentAt(), c.items().stream()
                                .map(i -> new ItemResponse(i.getId(), i.getProductName(), i.getQuantity(),
                                        i.getUnitPrice(), i.getNote(), i.getStatus().name(),
                                        d.options().getOrDefault(i.getId(), List.of())))
                                .toList()))
                .toList();
        return new AccountDetailResponse(a.getId(), a.getTicketNumber(), new Table(a.getTableId(), v.tableNumber()),
                a.getStatus().name(), a.getWaiterId(), v.waiterName(), a.getOpenedAt(), a.getVersion(), v.total(),
                commands, v.paid(), v.balance(), partialPaymentsEnabled);
    }
}
