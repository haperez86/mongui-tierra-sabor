package co.mongui.gestion.payments.api;

import java.util.List;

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

import co.mongui.gestion.payments.application.PaymentReceiptService;
import co.mongui.gestion.payments.application.PaymentService;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/** Cobro: solo el cajero registra el pago y cierra la cuenta. */
@RestController
@RequestMapping("/api/v1/accounts/{id}/payment")
class PaymentController {

    static final String OPERATION = "account.payment";

    private final PaymentService payments;
    private final PaymentReceiptService receipts;
    private final IdempotencyService idempotency;

    PaymentController(PaymentService payments, PaymentReceiptService receipts, IdempotencyService idempotency) {
        this.payments = payments;
        this.receipts = receipts;
        this.idempotency = idempotency;
    }

    /**
     * Registra el pago y cierra la cuenta. {@code Idempotency-Key} es obligatoria: un reintento con la misma clave y el
     * mismo cuerpo no cobra otra vez y devuelve {@code 200} con la respuesta original y {@code Idempotency-Replayed:
     * true}. Con otro cuerpo, 422. Si el cobro se rechaza, la clave no se consume.
     */
    @PostMapping
    @PreAuthorize("hasRole('CASHIER')")
    ResponseEntity<Object> pay(@PathVariable long id, @RequestHeader(IdempotencyService.KEY_HEADER) String key,
            @Valid @RequestBody PaymentRequests.Pay body, @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        var lines = lines(body);
        IdempotencyService.Outcome outcome = idempotency.execute(key, userId, OPERATION, String.valueOf(id), body,
                HttpStatus.CREATED,
                () -> PaymentResponse.from(payments.pay(id, userId, key, body.expectedVersion(), lines,
                        Boolean.TRUE.equals(body.confirmDuplicate()))));
        if (!outcome.replayed()) {
            return outcome.toResponse();
        }
        // La réplica responde 200 (no 201): no se cobró nada otra vez.
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
                .header(IdempotencyService.REPLAYED_HEADER, "true").body(outcome.body());
    }

    static List<PaymentService.Line> lines(PaymentRequests.Pay body) {
        return body.lines().stream()
                .map(l -> new PaymentService.Line(l.method(), l.amount(), l.reference(), l.cashReceivedAmount()))
                .toList();
    }

    /**
     * Comprobante del pago registrado de la cuenta, con la referencia de cada línea. Solo el cajero que registró el pago (el del token); un pago ajeno responde 404 como una cuenta sin pago; {@code 404} si la cuenta no existe o todavía no tiene pago.
     */
    @GetMapping
    @PreAuthorize("hasAnyRole('CASHIER', 'ADMIN')")
    PaymentReceiptResponse receipt(@PathVariable long id, Authentication authentication,
            @AuthenticationPrincipal Jwt jwt) {
        return PaymentReceiptResponse.from(
                receipts.of(id, CurrentUser.id(jwt), CurrentUser.hasRole(authentication, "ADMIN")));
    }
}
