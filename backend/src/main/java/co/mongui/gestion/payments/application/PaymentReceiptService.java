package co.mongui.gestion.payments.application;

import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.payments.domain.Payment;
import co.mongui.gestion.payments.domain.PaymentMethod;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/** Lee un pago ya registrado para mostrar o reimprimir su comprobante. Solo lectura: no cambia nada. */
@Service
public class PaymentReceiptService {

    public static final String NOT_PAID = "La cuenta no tiene un pago registrado.";

    /** El pago guardado con lo que el comprobante necesita de la cuenta, la mesa y los nombres de los medios. */
    public record StoredReceipt(Payment payment, long ticketNumber, int tableNumber, Map<String, String> methodNames) {
    }

    private final PaymentRepository payments;
    private final AccountRepository accounts;
    private final DiningTableRepository tables;
    private final PaymentMethodRepository methods;

    public PaymentReceiptService(PaymentRepository payments, AccountRepository accounts, DiningTableRepository tables,
            PaymentMethodRepository methods) {
        this.payments = payments;
        this.accounts = accounts;
        this.tables = tables;
        this.methods = methods;
    }

    /** @throws BusinessException 404 si la cuenta no existe o todavía no tiene pago */
    @Transactional(readOnly = true)
    public StoredReceipt of(long accountId) {
        Account account = accounts.findById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        Payment payment = payments.findByAccountId(accountId).orElseThrow(() -> BusinessException.notFound(NOT_PAID));
        int table = tables.findById(account.getTableId()).orElseThrow().getNumber();
        Map<String, String> names = methods.findByCodeIn(
                payment.getLines().stream().map(l -> l.getMethodCode()).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(PaymentMethod::getCode, PaymentMethod::getName, (a, b) -> a, java.util.HashMap::new));
        return new StoredReceipt(payment, account.getTicketNumber(), table, names);
    }
}
