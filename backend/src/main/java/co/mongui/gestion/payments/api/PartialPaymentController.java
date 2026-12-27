package co.mongui.gestion.payments.api;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.payments.application.PaymentQueries;
import co.mongui.gestion.payments.application.PaymentReceiptService;
import co.mongui.gestion.payments.application.PaymentService;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/** Partial payments of an account, and closing one whose payments already cover its total. */
@RestController
@RequestMapping("/api/v1/accounts/{id}")
class PartialPaymentController {

    static final String OPERATION = "account.partial-payment";

    /** Result of closing without a charge. */
    record ClosedResponse(Long accountId, String status, long total) {
    }

    private final PaymentService payments;
    private final PaymentQueries queries;
    private final PaymentReceiptService receipts;
    private final IdempotencyService idempotency;

    PartialPaymentController(PaymentService payments, PaymentQueries queries, PaymentReceiptService receipts,
            IdempotencyService idempotency) {
        this.payments = payments;
        this.queries = queries;
        this.receipts = receipts;
        this.idempotency = idempotency;
    }

    /** Same idempotency contract as the full charge: a replay answers {@code 200} and registers nothing. */
    @PostMapping("/payments")
    @PreAuthorize("hasRole('CASHIER')")
    ResponseEntity<Object> pay(@PathVariable long id, @RequestHeader(IdempotencyService.KEY_HEADER) String key,
            @Valid @RequestBody PaymentRequests.Pay body, @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        var lines = PaymentController.lines(body);
        IdempotencyService.Outcome outcome = idempotency.execute(key, userId, OPERATION, String.valueOf(id), body,
                HttpStatus.CREATED, () -> PartialPaymentResponse.from(payments.payPart(id, userId, key,
                        body.expectedVersion(), lines, Boolean.TRUE.equals(body.confirmDuplicate()))));
        if (!outcome.replayed()) {
            return outcome.toResponse();
        }
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
                .header(IdempotencyService.REPLAYED_HEADER, "true").body(outcome.body());
    }

    @GetMapping("/payments")
    @PreAuthorize("hasAnyRole('CASHIER', 'ADMIN')")
    StatementResponse statement(@PathVariable long id) {
        return StatementResponse.from(queries.statement(id));
    }

    @GetMapping("/payments/{paymentId}")
    @PreAuthorize("hasAnyRole('CASHIER', 'ADMIN')")
    PaymentReceiptResponse receipt(@PathVariable long id, @PathVariable long paymentId, Authentication authentication,
            @AuthenticationPrincipal Jwt jwt) {
        return PaymentReceiptResponse.ofAbono(receipts.ofPayment(id, paymentId, CurrentUser.id(jwt),
                CurrentUser.hasRole(authentication, "ADMIN")));
    }

    @PostMapping("/close-settled")
    @PreAuthorize("hasRole('CASHIER')")
    ClosedResponse closeSettled(@PathVariable long id, @Valid @RequestBody PaymentRequests.Close body) {
        var settled = payments.closeSettled(id, body.expectedVersion());
        return new ClosedResponse(id, settled.account().getStatus().name(), settled.total());
    }
}
