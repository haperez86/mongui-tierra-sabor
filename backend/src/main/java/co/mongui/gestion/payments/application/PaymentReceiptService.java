package co.mongui.gestion.payments.application;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.options.application.ItemOptionReader;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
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

    /**
     * Los pagos del comprobante (uno, o todos los abonos en el final) con lo que necesita de la cuenta, la mesa y los
     * nombres de los medios. {@code payment} es el último: el que da número y fecha.
     */
    public record StoredReceipt(List<Payment> payments, long ticketNumber, int tableNumber,
            Map<String, String> methodNames, List<Item> items, Long paidBefore) {

        public StoredReceipt(Payment payment, long ticketNumber, int tableNumber, Map<String, String> methodNames,
                List<Item> items) {
            this(List.of(payment), ticketNumber, tableNumber, methodNames, items, null);
        }

        public StoredReceipt(Payment payment, long ticketNumber, int tableNumber, Map<String, String> methodNames) {
            this(payment, ticketNumber, tableNumber, methodNames, List.of());
        }

        public Payment payment() {
            return payments.get(payments.size() - 1);
        }
    }

    /** Plato cobrado (los cancelados no se listan) con las opciones elegidas; {@code unitPrice} incluye sus recargos. */
    public record Item(String product, int quantity, long unitPrice, long subtotal, List<ItemOptionView> options) {
    }

    private final PaymentRepository payments;
    private final AccountRepository accounts;
    private final DiningTableRepository tables;
    private final PaymentMethodRepository methods;
    private final CommandItemRepository commandItems;
    private final ItemOptionReader itemOptions;

    public PaymentReceiptService(PaymentRepository payments, AccountRepository accounts, DiningTableRepository tables,
            PaymentMethodRepository methods, CommandItemRepository commandItems, ItemOptionReader itemOptions) {
        this.payments = payments;
        this.accounts = accounts;
        this.tables = tables;
        this.methods = methods;
        this.commandItems = commandItems;
        this.itemOptions = itemOptions;
    }

    /**
     * Comprobante del pago de la cuenta, o el final con todos sus abonos una vez cerrada. Lo consulta un cajero que
     * haya registrado alguno de esos pagos (el del token, nunca un dato del cliente) o el administrador. Para
     * cualquier otro responde igual que una cuenta sin pago, para no revelar que existe.
     *
     * @throws BusinessException 404 si la cuenta no existe, no está cobrada o el cajero no participó
     */
    @Transactional(readOnly = true)
    public StoredReceipt of(long accountId, long userId, boolean admin) {
        Account account = accounts.findById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        List<Payment> all = payments.findByAccountIdOrderByIdAsc(accountId);
        List<Payment> shown = all.stream().filter(p -> !p.isVoided()).toList();
        // Una cuenta anulada se sigue pudiendo reimprimir, como antes.
        if (shown.isEmpty()) {
            shown = voidedWithAccount(account, all);
        }
        // Una cuenta viva o cerrada con saldo no cobrado no tiene comprobante final: solo el de cada abono.
        if (shown.isEmpty() || account.isLive() || account.getWrittenOffAmount() != null
                || !admin && shown.stream().noneMatch(p -> mine(p, userId))) {
            throw BusinessException.notFound(NOT_PAID);
        }
        return build(account, shown);
    }

    /** {@link #of(long, long, boolean)} para un cajero. */
    @Transactional(readOnly = true)
    public StoredReceipt of(long accountId, long cashierId) {
        return of(accountId, cashierId, false);
    }

    /**
     * Comprobante de un abono: para cualquier cajero o el administrador. El pago que cubrió él solo toda la cuenta
     * sigue siendo de quien lo registró.
     */
    @Transactional(readOnly = true)
    public StoredReceipt ofPayment(long accountId, long paymentId, long userId, boolean admin) {
        Account account = accounts.findById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        List<Payment> all = payments.findByAccountIdOrderByIdAsc(accountId);
        Payment payment = payments.findById(paymentId)
                .filter(p -> p.getAccountId() == accountId && (admin || mine(p, userId) || isAbono(p, all)))
                .filter(p -> !p.isVoided() || voidedWithAccount(account, all).contains(p))
                .orElseThrow(() -> BusinessException.notFound(NOT_PAID));
        StoredReceipt receipt = build(account, List.of(payment));
        // Lo abonado antes de este pago, tal como estaba en ese momento (un abono anulado después todavía contaba).
        long paidBefore = all.stream().filter(p -> p.getId() < payment.getId())
                .filter(p -> p.getVoidedAt() == null || p.getVoidedAt().isAfter(payment.getPaidAt()))
                .mapToLong(Payment::getTotal).sum();
        return new StoredReceipt(receipt.payments(), receipt.ticketNumber(), receipt.tableNumber(), receipt.methodNames(),
                receipt.items(), paidBefore);
    }

    /** Los pagos anulados junto con la cuenta; un abono anulado antes, por separado, no forma parte de su comprobante. */
    private static List<Payment> voidedWithAccount(Account account, List<Payment> all) {
        if (account.getStatus() != AccountStatus.VOIDED) {
            return List.of();
        }
        Instant voided = all.stream().map(Payment::getVoidedAt).filter(Objects::nonNull).max(Instant::compareTo).orElse(null);
        return all.stream().filter(p -> voided != null && voided.equals(p.getVoidedAt())).toList();
    }

    private static boolean isAbono(Payment payment, List<Payment> all) {
        return all.size() > 1 || payment.getBalanceAfter() != null && payment.getBalanceAfter() > 0;
    }

    private static boolean mine(Payment payment, long userId) {
        return payment.getCashierId() != null && payment.getCashierId() == userId;
    }

    private StoredReceipt build(Account account, List<Payment> shown) {
        int table = tables.findById(account.getTableId()).orElseThrow().getNumber();
        Map<String, String> names = methodNames(shown);
        List<CommandItem> lines = commandItems.findByAccountIdOrderByIdAsc(account.getId()).stream()
                .filter(i -> i.getStatus() != ItemStatus.CANCELLED).toList();
        Map<Long, List<ItemOptionView>> options = itemOptions.byItems(lines.stream().map(CommandItem::getId).toList());
        List<Item> items = lines.stream().map(i -> new Item(i.getProductName(), i.getQuantity(), i.getUnitPrice(),
                i.subtotal(), options.getOrDefault(i.getId(), List.of()))).toList();
        return new StoredReceipt(shown, account.getTicketNumber(), table, names, items, null);
    }

    /** Nombre de cada medio usado en estos pagos. */
    public Map<String, String> methodNames(List<Payment> list) {
        return methods.findByCodeIn(
                list.stream().flatMap(p -> p.getLines().stream()).map(l -> l.getMethodCode()).collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(PaymentMethod::getCode, PaymentMethod::getName, (a, b) -> a, java.util.HashMap::new));
    }
}
