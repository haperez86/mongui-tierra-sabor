package co.mongui.gestion.payments.application;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.domain.Account;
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

    /** El pago guardado con lo que el comprobante necesita de la cuenta, la mesa y los nombres de los medios. */
    public record StoredReceipt(Payment payment, long ticketNumber, int tableNumber, Map<String, String> methodNames,
            List<Item> items) {

        public StoredReceipt(Payment payment, long ticketNumber, int tableNumber, Map<String, String> methodNames) {
            this(payment, ticketNumber, tableNumber, methodNames, List.of());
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
     * Comprobante del pago de la cuenta, solo para el cajero que lo registró. El cajero es el del token (nunca un dato del
     * cliente). Un pago de otro cajero, o histórico sin cajero atribuido, responde igual que una cuenta sin pago, para no
     * revelar que existe.
     *
     * @throws BusinessException 404 si la cuenta no existe, no tiene pago o el pago no es de {@code cashierId}
     */
    @Transactional(readOnly = true)
    public StoredReceipt of(long accountId, long cashierId) {
        Account account = accounts.findById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        Payment payment = payments.findByAccountId(accountId).orElseThrow(() -> BusinessException.notFound(NOT_PAID));
        if (payment.getCashierId() == null || payment.getCashierId() != cashierId) {
            throw BusinessException.notFound(NOT_PAID);
        }
        int table = tables.findById(account.getTableId()).orElseThrow().getNumber();
        Map<String, String> names = methods.findByCodeIn(
                payment.getLines().stream().map(l -> l.getMethodCode()).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(PaymentMethod::getCode, PaymentMethod::getName, (a, b) -> a, java.util.HashMap::new));
        List<CommandItem> lines = commandItems.findByAccountIdOrderByIdAsc(accountId).stream()
                .filter(i -> i.getStatus() != ItemStatus.CANCELLED).toList();
        Map<Long, List<ItemOptionView>> options = itemOptions.byItems(lines.stream().map(CommandItem::getId).toList());
        List<Item> items = lines.stream().map(i -> new Item(i.getProductName(), i.getQuantity(), i.getUnitPrice(),
                i.subtotal(), options.getOrDefault(i.getId(), List.of()))).toList();
        return new StoredReceipt(payment, account.getTicketNumber(), table, names, items);
    }
}
