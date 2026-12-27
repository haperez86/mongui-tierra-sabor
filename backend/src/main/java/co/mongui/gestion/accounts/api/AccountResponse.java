package co.mongui.gestion.accounts.api;

import java.time.Instant;

import co.mongui.gestion.accounts.application.AccountService;

/** Cuenta para listas y para la respuesta de abrirla. {@code version} es la de lo cobrable. */
public record AccountResponse(Long id, long ticketNumber, Long tableId, int tableNumber, String status, Long waiterId,
        String waiterName, Instant openedAt, long version, long total, long paid, long balance) {

    static AccountResponse from(AccountService.View v) {
        var a = v.account();
        return new AccountResponse(a.getId(), a.getTicketNumber(), a.getTableId(), v.tableNumber(),
                a.getStatus().name(), a.getWaiterId(), v.waiterName(), a.getOpenedAt(), a.getVersion(), v.total(), v.paid(), v.balance());
    }
}
