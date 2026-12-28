package co.mongui.gestion.payments.application;

import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.LinkedHashMap;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.cash.application.StaleShiftPolicy;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.payments.domain.Payment;
import co.mongui.gestion.payments.domain.PaymentLine;
import co.mongui.gestion.payments.domain.PaymentMethod;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.shared.idempotency.IdempotencyService;

/**
 * Cobro y cierre de una cuenta (E7-2 a E7-4). Todo ocurre en una transacción con la fila de la cuenta bloqueada
 * (FOR UPDATE), el mismo bloqueo de comandas, cancelaciones y cambios de estado de la cuenta: el cobro se serializa
 * con ellos. Orden de validación (L4, D-E7-13): estado, versión, platos sin entregar, líneas y suma. {@code
 * UNIQUE(payment.account_id)} es la defensa final contra el doble cobro.
 *
 * <p>La reintentabilidad (misma clave, mismo cuerpo) la resuelve {@code IdempotencyService} antes de llegar aquí.
 *
 * <p>Sin caja (E8) ni comprobante (E7-6). Los platos {@code DELIVERED} y {@code CANCELLED} no bloquean; uno vivo sin
 * entregar sí ({@code UNDELIVERED_ITEMS}, sin confirmación). No hace falta bloquear los platos: con la cuenta bloqueada
 * y sin comandas nuevas, un plato entregado o cancelado no vuelve a un estado vivo.
 */
@Service
public class PaymentService {

    public static final String CLOSE_NOT_REQUESTED = "La cuenta aún no tiene el cierre solicitado: el mesero debe solicitarlo.";
    public static final String CASH_CLOSED = "No hay una caja abierta: ábrela para cobrar.";
    public static final String ALREADY_CLOSED = "La cuenta ya está cerrada.";
    public static final String ALREADY_VOIDED = "La cuenta se anuló: ya no se puede cobrar.";
    public static final String ALREADY_CANCELLED = "La cuenta se canceló al liberar la mesa: ya no se puede cobrar.";
    public static final String STALE_ACCOUNT = "La cuenta cambió desde que se cargó: revísala antes de cobrar.";
    public static final String UNDELIVERED_ITEMS = "Hay platos sin entregar: entrégalos antes de cobrar.";
    public static final String PAYMENT_MISMATCH = "La suma de los pagos no coincide con el total de la cuenta.";
    public static final String METHOD_INVALID = "Un medio de pago no existe o está inactivo.";
    public static final String CASH_REPEATED = "El efectivo va en una sola línea por cobro.";
    public static final String AMOUNT_INVALID = "Cada monto debe ser un entero de 1 en adelante.";
    public static final String REFERENCE_REQUIRED_MESSAGE = "Falta la referencia de la transacción de %s.";
    public static final String REFERENCE_NOT_ALLOWED_MESSAGE = "El efectivo no lleva referencia de transacción.";
    public static final String REFERENCE_INVALID = "La referencia no puede tener más de 60 caracteres ni caracteres de control.";
    public static final String CASH_RECEIVED_NOT_ALLOWED_MESSAGE = "Solo el efectivo admite efectivo recibido y cambio.";
    public static final String CASH_RECEIVED_INSUFFICIENT_MESSAGE = "El efectivo recibido no puede ser menor que el valor aplicado.";
    public static final String PAYMENT_EXCEEDS_BALANCE = "El abono supera el saldo de la cuenta.";
    public static final String PARTIAL_DISABLED = "Los abonos están desactivados: cobra el saldo completo.";
    public static final String BALANCE_SETTLED = "Los abonos ya cubren el total: usa «Cerrar cuenta».";
    public static final String BALANCE_PENDING = "La cuenta aún tiene saldo por cobrar.";
    public static final String REFERENCE_REPEATED = "Esa referencia ya está registrada en esta cuenta.";
    public static final String DUPLICATE_SUSPECTED = "Hay otro pago con el mismo medio y valor: confirma que no es el mismo.";
    public static final int REFERENCE_MAX = 60;

    /** Medios digitales cuya referencia de transacción es obligatoria (docs/14 §5). La tarjeta la admite opcional. */
    static final Set<String> REFERENCE_REQUIRED = Set.of("NEQUI", "DAVIPLATA", "TRANSFER");

    /**
     * Una línea del pago solicitado: medio, monto aplicado, la referencia propia de esa línea y, solo en efectivo, el
     * efectivo que entregó el cliente. Referencia y efectivo recibido pueden ser nulos.
     */
    public record Line(String method, long amount, String reference, Long cashReceivedAmount) {

        public Line(String method, long amount, String reference) {
            this(method, amount, reference, null);
        }

        public Line(String method, long amount) {
            this(method, amount, null, null);
        }
    }

    /** Cuenta cerrada sin cobro porque los abonos ya cubrían el total. */
    public record Settled(Account account, long total) {
    }

    /** Resultado del cobro: el pago guardado y la cuenta (cerrada, o con saldo si fue un abono parcial). */
    public record Receipt(Payment payment, Account account) {
    }

    private final AccountRepository accounts;
    private final CommandItemRepository items;
    private final PaymentMethodRepository methods;
    private final PaymentRepository payments;
    private final CashSessionRepository cashSessions;
    private final StaleShiftPolicy staleShift;
    private final Clock clock;
    private final boolean partialEnabled;

    public PaymentService(AccountRepository accounts, CommandItemRepository items, PaymentMethodRepository methods,
            PaymentRepository payments, CashSessionRepository cashSessions, StaleShiftPolicy staleShift, Clock clock,
            @Value("${app.payments.partial-enabled:false}") boolean partialEnabled) {
        this.accounts = accounts;
        this.items = items;
        this.methods = methods;
        this.payments = payments;
        this.cashSessions = cashSessions;
        this.staleShift = staleShift;
        this.clock = clock;
        this.partialEnabled = partialEnabled;
    }

    public boolean partialPaymentsEnabled() {
        return partialEnabled;
    }

    /**
     * «Cobrar todo»: registra un pago por el saldo (el total si no hay abonos) y cierra la cuenta.
     *
     * @throws BusinessException 404 cuenta; 403 {@code CASH_CLOSED}; 409 {@code ACCOUNT_NOT_OPEN} (cerrada), {@code CLOSE_NOT_REQUESTED}
     *         (abierta), {@code CASH_CLOSE_REQUIRED} (turno de una jornada anterior), {@code STALE_ACCOUNT}, {@code UNDELIVERED_ITEMS},
     *         {@code PAYMENT_MISMATCH}, {@code BALANCE_SETTLED}, {@code PAYMENT_REFERENCE_REPEATED},
     *         {@code DUPLICATE_PAYMENT_SUSPECTED}; 400 monto o efectivo en más de una línea; 422 {@code PAYMENT_METHOD_INVALID}
     */
    @Transactional
    public Receipt pay(long accountId, long cashierId, String idempotencyKey, long expectedVersion, List<Line> lines,
            boolean confirmDuplicate) {
        Account account = lockForCharge(accountId);
        CashSession cash = payableCash();
        requireVersion(account, expectedVersion);
        List<CommandItem> all = items.findByAccountIdOrderByIdAsc(accountId);
        requireDelivered(all);
        List<PaymentLine> paymentLines = validateLines(lines);
        List<Payment> active = activePayments(accountId);
        long total = total(all);
        long balance = total - sum(active);
        if (balance == 0 && !active.isEmpty()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "BALANCE_SETTLED", BALANCE_SETTLED);
        }
        long paid = lines.stream().mapToLong(Line::amount).sum();
        if (paid != balance) {
            throw new BusinessException(HttpStatus.CONFLICT, PAYMENT_MISMATCH,
                    Map.of("code", "PAYMENT_MISMATCH", "total", balance, "paid", paid));
        }
        requireNotDuplicated(active, paymentLines, confirmDuplicate);
        account.close(clock.instant());
        Payment payment = save(new Payment(accountId, balance, idempotencyKey, cashierId, account.getClosedAt(),
                cash.getId(), paymentLines, 0));
        return new Receipt(payment, account);
    }

    /** {@link #pay(long, long, String, long, List, boolean)} sin confirmación de duplicado. */
    @Transactional
    public Receipt pay(long accountId, long cashierId, String idempotencyKey, long expectedVersion, List<Line> lines) {
        return pay(accountId, cashierId, idempotencyKey, expectedVersion, lines, false);
    }

    /**
     * Un abono por parte del saldo, o por todo el saldo (entonces cierra la cuenta). Los platos sin entregar solo
     * impiden el abono que cierra. Con el interruptor apagado no se crean abonos parciales.
     *
     * @throws BusinessException los de {@link #pay} y además 409 {@code PAYMENT_EXCEEDS_BALANCE},
     *         {@code PARTIAL_PAYMENTS_DISABLED}
     */
    @Transactional
    public Receipt payPart(long accountId, long cashierId, String idempotencyKey, long expectedVersion,
            List<Line> lines, boolean confirmDuplicate) {
        Account account = lockForCharge(accountId);
        CashSession cash = payableCash();
        requireVersion(account, expectedVersion);
        List<PaymentLine> paymentLines = validateLines(lines);
        if (paymentLines.isEmpty()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, AMOUNT_INVALID);
        }
        List<CommandItem> all = items.findByAccountIdOrderByIdAsc(accountId);
        List<Payment> active = activePayments(accountId);
        long balance = total(all) - sum(active);
        long amount = lines.stream().mapToLong(Line::amount).sum();
        if (amount > balance) {
            throw new BusinessException(HttpStatus.CONFLICT, PAYMENT_EXCEEDS_BALANCE,
                    Map.of("code", "PAYMENT_EXCEEDS_BALANCE", "balance", balance, "paid", amount));
        }
        boolean closes = amount == balance;
        if (!closes && !partialEnabled) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "PARTIAL_PAYMENTS_DISABLED", PARTIAL_DISABLED);
        }
        if (closes) {
            requireDelivered(all);
        }
        requireNotDuplicated(active, paymentLines, confirmDuplicate);
        Instant now = clock.instant();
        if (closes) {
            account.close(now);
        } else {
            account.registerPayment();
        }
        Payment payment = save(new Payment(accountId, amount, idempotencyKey, cashierId, now, cash.getId(),
                paymentLines, balance - amount));
        return new Receipt(payment, account);
    }

    /**
     * «Cerrar cuenta»: los abonos ya cubren el total (se quitó un plato) y el cajero confirma el cierre. No hay cobro.
     *
     * @throws BusinessException 404; 409 {@code ACCOUNT_NOT_OPEN}, {@code CLOSE_NOT_REQUESTED}, {@code STALE_ACCOUNT},
     *         {@code BALANCE_PENDING}, {@code UNDELIVERED_ITEMS}
     */
    @Transactional
    public Settled closeSettled(long accountId, long expectedVersion) {
        Account account = lockForCharge(accountId);
        requireVersion(account, expectedVersion);
        List<CommandItem> all = items.findByAccountIdOrderByIdAsc(accountId);
        List<Payment> active = activePayments(accountId);
        long total = total(all);
        if (active.isEmpty() || total != sum(active)) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "BALANCE_PENDING", BALANCE_PENDING);
        }
        requireDelivered(all);
        account.close(clock.instant());
        return new Settled(account, total);
    }

    private Account lockForCharge(long accountId) {
        Account account = accounts.lockById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        String finished = switch (account.getStatus()) {
            case CLOSED -> ALREADY_CLOSED;
            case CANCELLED -> ALREADY_CANCELLED;
            case VOIDED -> ALREADY_VOIDED;
            default -> null;
        };
        if (finished != null) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", finished);
        }
        if (account.getStatus() != AccountStatus.PAYMENT_REQUESTED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "CLOSE_NOT_REQUESTED", CLOSE_NOT_REQUESTED);
        }
        return account;
    }

    /**
     * El cobro exige caja abierta (RN-11, E8) de la jornada (RN-18). Se bloquea el turno después de la cuenta: orden
     * cuenta -> turno; el cierre de caja solo toma el turno, así que un cobro y un cierre se serializan.
     */
    private CashSession payableCash() {
        CashSession cash = cashSessions.lockOpen()
                .orElseThrow(() -> BusinessException.coded(HttpStatus.FORBIDDEN, "CASH_CLOSED", CASH_CLOSED));
        staleShift.requirePayable(cash);
        return cash;
    }

    private static void requireVersion(Account account, long expectedVersion) {
        if (account.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_ACCOUNT", STALE_ACCOUNT);
        }
    }

    private static void requireDelivered(List<CommandItem> all) {
        long pending = all.stream().filter(i -> i.getStatus() != ItemStatus.DELIVERED && i.getStatus() != ItemStatus.CANCELLED)
                .count();
        if (pending > 0) {
            throw new BusinessException(HttpStatus.CONFLICT, UNDELIVERED_ITEMS,
                    Map.of("code", "UNDELIVERED_ITEMS", "pendingItems", pending));
        }
    }

    private List<Payment> activePayments(long accountId) {
        return payments.findByAccountIdOrderByIdAsc(accountId).stream().filter(p -> !p.isVoided()).toList();
    }

    private static long total(List<CommandItem> all) {
        return all.stream().mapToLong(CommandItem::subtotal).sum();
    }

    private static long sum(List<Payment> active) {
        return active.stream().mapToLong(Payment::getTotal).sum();
    }

    /**
     * Protección contra el abono repetido, contra los pagos activos de la cuenta: la misma referencia en el mismo medio
     * se rechaza siempre; el mismo medio y valor exige que el cajero confirme.
     */
    private static void requireNotDuplicated(List<Payment> active, List<PaymentLine> lines, boolean confirmDuplicate) {
        for (PaymentLine line : lines) {
            for (Payment previous : active) {
                for (PaymentLine paid : previous.getLines()) {
                    if (line.getReference() != null && line.getMethodCode().equals(paid.getMethodCode())
                            && line.getReference().equalsIgnoreCase(paid.getReference())) {
                        throw referenceRepeated(line);
                    }
                }
            }
        }
        Set<String> references = new HashSet<>();
        for (PaymentLine line : lines) {
            if (line.getReference() != null
                    && !references.add(line.getMethodCode() + '|' + line.getReference().toLowerCase(Locale.ROOT))) {
                throw referenceRepeated(line);
            }
        }
        if (confirmDuplicate) {
            return;
        }
        // One confirmation accepts them all, so the cashier has to see them all.
        Set<Map<String, Object>> suspects = new LinkedHashSet<>();
        for (PaymentLine line : lines) {
            for (Payment previous : active) {
                for (PaymentLine paid : previous.getLines()) {
                    if (line.getMethodCode().equals(paid.getMethodCode()) && line.getAmount() == paid.getAmount()) {
                        suspects.add(Map.of("previousPaidAt", previous.getPaidAt().toString(), "amount",
                                paid.getAmount(), "method", paid.getMethodCode()));
                    }
                }
            }
        }
        Map<List<Object>, Long> alike = lines.stream().collect(Collectors.groupingBy(
                l -> List.<Object>of(l.getMethodCode(), l.getAmount()), LinkedHashMap::new, Collectors.counting()));
        alike.forEach((key, times) -> {
            if (times > 1) {
                // Lines of this same request: there is no earlier payment to show.
                suspects.add(Map.of("method", key.get(0), "amount", key.get(1), "lines", times));
            }
        });
        if (suspects.isEmpty()) {
            return;
        }
        // The first one also goes at the top level, as before.
        Map<String, Object> properties = new HashMap<>(suspects.iterator().next());
        properties.remove("lines");
        properties.put("code", "DUPLICATE_PAYMENT_SUSPECTED");
        properties.put("duplicates", List.copyOf(suspects));
        throw new BusinessException(HttpStatus.CONFLICT, DUPLICATE_SUSPECTED, properties);
    }

    private static BusinessException referenceRepeated(PaymentLine line) {
        return new BusinessException(HttpStatus.CONFLICT, REFERENCE_REPEATED, Map.of("code",
                "PAYMENT_REFERENCE_REPEATED", "method", line.getMethodCode(), "reference", line.getReference()));
    }

    private Payment save(Payment payment) {
        try {
            return payments.saveAndFlush(payment);
        } catch (DataIntegrityViolationException e) {
            // La clave es única en toda la tabla. Cualquier otra violación es un error real y no se disfraza.
            if (String.valueOf(e.getMostSpecificCause().getMessage()).contains("uq_payment_idempotency_key")) {
                throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "IDEMPOTENCY_KEY_REUSED",
                        IdempotencyService.KEY_REUSED);
            }
            throw e;
        }
    }

    /**
     * Montos de 1 en adelante, un medio una sola vez, todos existentes y activos, y la referencia de cada línea según su
     * medio. Devuelve las líneas a guardar con la referencia ya normalizada; no persiste nada, así que un rechazo no deja
     * un pago a medias.
     */
    private List<PaymentLine> validateLines(List<Line> lines) {
        Set<String> seen = new HashSet<>();
        for (Line line : lines) {
            if (line.amount() < 1) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, AMOUNT_INVALID);
            }
            seen.add(line.method());
        }
        if (seen.isEmpty()) {
            return List.of();
        }
        Map<String, PaymentMethod> found = methods.findByCodeIn(seen).stream()
                .collect(Collectors.toMap(PaymentMethod::getCode, Function.identity()));
        for (String code : seen) {
            PaymentMethod method = found.get(code);
            if (method == null || !method.isActive()) {
                throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_METHOD_INVALID", METHOD_INVALID);
            }
        }
        if (lines.stream().filter(l -> found.get(l.method()).isCash()).count() > 1) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, CASH_REPEATED);
        }
        return lines.stream().map(l -> {
            PaymentMethod method = found.get(l.method());
            return new PaymentLine(l.method(), l.amount(), referenceOf(l, method), cashReceivedOf(l, method));
        }).toList();
    }

    /** La referencia de una línea: obligatoria en Nequi, Daviplata y transferencia, opcional en tarjeta, ninguna en efectivo. */
    private static String referenceOf(Line line, PaymentMethod method) {
        String reference = line.reference() == null ? "" : line.reference().strip();
        if (reference.length() > REFERENCE_MAX || reference.codePoints().anyMatch(Character::isISOControl)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, REFERENCE_INVALID);
        }
        if (method.isCash()) {
            if (!reference.isEmpty()) {
                throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_REFERENCE_NOT_ALLOWED",
                        REFERENCE_NOT_ALLOWED_MESSAGE);
            }
            return null;
        }
        if (reference.isEmpty()) {
            if (REFERENCE_REQUIRED.contains(method.getCode())) {
                throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_REFERENCE_REQUIRED",
                        REFERENCE_REQUIRED_MESSAGE.formatted(method.getName()));
            }
            return null;
        }
        return reference;
    }

    /**
     * Efectivo recibido de una línea. Solo el efectivo lo lleva: sin valor explícito se asume pago exacto (recibido =
     * aplicado); con valor, nunca menor que lo aplicado. En un medio digital se rechaza. El cambio no se guarda: se deriva.
     */
    private static Long cashReceivedOf(Line line, PaymentMethod method) {
        Long received = line.cashReceivedAmount();
        if (!method.isCash()) {
            if (received != null) {
                throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_CASH_RECEIVED_NOT_ALLOWED",
                        CASH_RECEIVED_NOT_ALLOWED_MESSAGE);
            }
            return null;
        }
        if (received == null) {
            return line.amount();
        }
        if (received < line.amount()) {
            throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_CASH_RECEIVED_INSUFFICIENT",
                    CASH_RECEIVED_INSUFFICIENT_MESSAGE);
        }
        return received;
    }
}
