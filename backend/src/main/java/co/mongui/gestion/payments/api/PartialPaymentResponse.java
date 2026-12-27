package co.mongui.gestion.payments.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.payments.application.PaymentService;

/** A registered abono and what is left to pay after it. */
public record PartialPaymentResponse(Long paymentId, Long accountId, String accountStatus, long amount, long balance,
        long version, Instant paidAt, List<PaymentResponse.LineRef> lines) {

    static PartialPaymentResponse from(PaymentService.Receipt receipt) {
        var payment = receipt.payment();
        var account = receipt.account();
        return new PartialPaymentResponse(payment.getId(), account.getId(), account.getStatus().name(),
                payment.getTotal(), payment.getBalanceAfter(), account.getVersion(), payment.getPaidAt(),
                PaymentResponse.from(receipt).lines());
    }
}
