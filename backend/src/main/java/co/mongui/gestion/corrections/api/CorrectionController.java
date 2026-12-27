package co.mongui.gestion.corrections.api;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.corrections.application.CorrectionQueries;
import co.mongui.gestion.corrections.application.CorrectionService;
import co.mongui.gestion.corrections.application.DataResetService;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/**
 * Módulo Correcciones: solo el administrador (la cadena de filtros ya responde 403 a los demás; {@code @PreAuthorize} es
 * la segunda capa). El motivo se valida en el servicio para responder {@code 400 REASON_REQUIRED} con código estable.
 * Liberar una mesa sigue siendo {@code POST /api/v1/tables/{id}/release}.
 */
@RestController
@RequestMapping("/api/v1/corrections")
@PreAuthorize("hasRole('ADMIN')")
class CorrectionController {

    private final CorrectionService corrections;
    private final CorrectionQueries queries;
    private final DataResetService reset;

    CorrectionController(CorrectionService corrections, CorrectionQueries queries, DataResetService reset) {
        this.corrections = corrections;
        this.queries = queries;
        this.reset = reset;
    }

    record RemoveItemRequest(@NotNull Long expectedVersion, boolean restock, String reason) {
    }

    record VoidAccountRequest(@NotNull Long expectedVersion, boolean restock, String reason) {
    }

    record AbonoRequest(@NotNull Long expectedVersion, String reason) {
    }

    record VoidCashRequest(@NotNull Long expectedVersion, String reason) {
    }

    record ResetRequest(String confirmation, String reason) {
    }

    @GetMapping("/open-accounts")
    List<CorrectionQueries.OpenAccount> openAccounts() {
        return queries.openAccounts();
    }

    @GetMapping("/paid-accounts")
    List<CorrectionQueries.PaidAccount> paidAccounts(@RequestParam(defaultValue = "30") int limit) {
        return queries.paidAccounts(limit);
    }

    @GetMapping("/cash-sessions")
    List<CorrectionQueries.CashSessionRow> cashSessions(@RequestParam(defaultValue = "30") int limit) {
        return queries.cashSessions(limit);
    }

    @GetMapping("/audit")
    CorrectionQueries.AuditPage audit(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size, @RequestParam(required = false) String kind,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) Long actorId) {
        return queries.audit(page, size, new CorrectionQueries.AuditFilter(kind, from, to, actorId));
    }

    @PostMapping("/items/{itemId}/remove")
    CorrectionService.ItemRemoved removeItem(@PathVariable long itemId, @Valid @RequestBody RemoveItemRequest body,
            @AuthenticationPrincipal Jwt jwt) {
        return corrections.removeItem(itemId, body.expectedVersion(), body.restock(), body.reason(), CurrentUser.id(jwt));
    }

    @PostMapping("/accounts/{accountId}/void")
    CorrectionService.AccountVoided voidAccount(@PathVariable long accountId, @Valid @RequestBody VoidAccountRequest body,
            @AuthenticationPrincipal Jwt jwt) {
        return corrections.voidAccount(accountId, body.expectedVersion(), body.restock(), body.reason(),
                CurrentUser.id(jwt));
    }

    @PostMapping("/payments/{paymentId}/void")
    CorrectionService.AbonoVoided voidPayment(@PathVariable long paymentId, @Valid @RequestBody AbonoRequest body,
            @AuthenticationPrincipal Jwt jwt) {
        return corrections.voidPayment(paymentId, body.expectedVersion(), body.reason(), CurrentUser.id(jwt));
    }

    @PostMapping("/accounts/{accountId}/write-off")
    CorrectionService.WrittenOff writeOff(@PathVariable long accountId, @Valid @RequestBody AbonoRequest body,
            @AuthenticationPrincipal Jwt jwt) {
        return corrections.writeOff(accountId, body.expectedVersion(), body.reason(), CurrentUser.id(jwt));
    }

    @PostMapping("/cash-sessions/{id}/void")
    CorrectionService.CashVoided voidCashSession(@PathVariable long id, @Valid @RequestBody VoidCashRequest body,
            @AuthenticationPrincipal Jwt jwt) {
        return corrections.voidCashSession(id, body.expectedVersion(), body.reason(), CurrentUser.id(jwt));
    }

    @PostMapping("/reset")
    Map<String, Object> reset(@RequestBody ResetRequest body, @AuthenticationPrincipal Jwt jwt) {
        DataResetService.Reset result = reset.reset(body.confirmation(), body.reason(), CurrentUser.id(jwt));
        return Map.of("backupFile", result.backupFile(), "deleted", result.deleted());
    }
}
