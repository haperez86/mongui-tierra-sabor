package co.mongui.gestion.accounts.api;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/**
 * Cuentas: el mesero abre la de una mesa libre y queda como responsable; mesero (solo las suyas), cajero y
 * administrador las listan y consultan.
 */
@RestController
@RequestMapping("/api/v1/accounts")
class AccountController {

    private final AccountService accounts;

    private final boolean partialPaymentsEnabled;

    AccountController(AccountService accounts,
            @Value("${app.payments.partial-enabled:false}") boolean partialPaymentsEnabled) {
        this.accounts = accounts;
        this.partialPaymentsEnabled = partialPaymentsEnabled;
    }

    @PostMapping
    @PreAuthorize("hasRole('WAITER')")
    @ResponseStatus(HttpStatus.CREATED)
    AccountResponse open(@Valid @RequestBody AccountRequests.Open body, @AuthenticationPrincipal Jwt jwt) {
        return AccountResponse.from(accounts.open(body.tableId(), CurrentUser.id(jwt)));
    }

    /** Solicita el cierre: la cuenta deja de admitir comandas y queda por cobrar (el cajero cobra en {@code /payment}). */
    @PostMapping("/{id}/request-close")
    @PreAuthorize("hasRole('WAITER')")
    AccountResponse requestClose(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return AccountResponse.from(accounts.requestClose(id, CurrentUser.id(jwt)));
    }

    /** Reabre una cuenta con el cierre solicitado. Solo el responsable. */
    @PostMapping("/{id}/reopen")
    @PreAuthorize("hasRole('WAITER')")
    AccountResponse reopen(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return AccountResponse.from(accounts.reopen(id, CurrentUser.id(jwt)));
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER', 'WAITER')")
    List<AccountResponse> list(@RequestParam(required = false) List<AccountStatus> status,
            Authentication authentication, @AuthenticationPrincipal Jwt jwt) {
        Long onlyWaiter = CurrentUser.hasRole(authentication, "WAITER") ? CurrentUser.id(jwt) : null;
        return accounts.list(status, onlyWaiter).stream().map(AccountResponse::from).toList();
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER', 'WAITER')")
    AccountDetailResponse detail(@PathVariable long id, Authentication authentication, @AuthenticationPrincipal Jwt jwt) {
        boolean waiter = CurrentUser.hasRole(authentication, "WAITER");
        return AccountDetailResponse.from(accounts.detail(id, CurrentUser.id(jwt), waiter), partialPaymentsEnabled);
    }
}
