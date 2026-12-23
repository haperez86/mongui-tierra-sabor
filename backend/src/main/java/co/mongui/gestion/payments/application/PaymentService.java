package co.mongui.gestion.payments.application;

import java.time.Clock;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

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
    public static final String METHOD_REPEATED = "Un medio de pago no puede repetirse en el mismo pago.";
    public static final String AMOUNT_INVALID = "Cada monto debe ser un entero de 1 en adelante.";
    public static final String REFERENCE_REQUIRED_MESSAGE = "Falta la referencia de la transacción de %s.";
    public static final String REFERENCE_NOT_ALLOWED_MESSAGE = "El efectivo no lleva referencia de transacción.";
    public static final String REFERENCE_INVALID = "La referencia no puede tener más de 60 caracteres ni caracteres de control.";
    public static final String CASH_RECEIVED_NOT_ALLOWED_MESSAGE = "Solo el efectivo admite efectivo recibido y cambio.";
    public static final String CASH_RECEIVED_INSUFFICIENT_MESSAGE = "El efectivo recibido no puede ser menor que el valor aplicado.";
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

    /** Resultado del cobro: el pago guardado y la cuenta ya cerrada. */
    public record Receipt(Payment payment, Account account) {
    }

    private final AccountRepository accounts;
    private final CommandItemRepository items;
    private final PaymentMethodRepository methods;
    private final PaymentRepository payments;
    private final CashSessionRepository cashSessions;
    private final StaleShiftPolicy staleShift;
    private final Clock clock;

    public PaymentService(AccountRepository accounts, CommandItemRepository items, PaymentMethodRepository methods,
            PaymentRepository payments, CashSessionRepository cashSessions, StaleShiftPolicy staleShift, Clock clock) {
        this.accounts = accounts;
        this.items = items;
        this.methods = methods;
        this.payments = payments;
        this.cashSessions = cashSessions;
        this.staleShift = staleShift;
        this.clock = clock;
    }

    /**
     * Registra el pago y cierra la cuenta.
     *
     * @throws BusinessException 404 cuenta; 403 {@code CASH_CLOSED}; 409 {@code ACCOUNT_NOT_OPEN} (cerrada), {@code CLOSE_NOT_REQUESTED}
     *         (abierta), {@code CASH_CLOSE_REQUIRED} (turno de una jornada anterior), {@code STALE_ACCOUNT}, {@code UNDELIVERED_ITEMS}, {@code PAYMENT_MISMATCH}; 400 monto o medio
     *         repetido; 422 {@code PAYMENT_METHOD_INVALID}
     */
    @Transactional
    public Receipt pay(long accountId, long cashierId, String idempotencyKey, long expectedVersion, List<Line> lines) {
        Account account = accounts.lockById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        if (account.getStatus() == AccountStatus.CLOSED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", ALREADY_CLOSED);
        }
        if (account.getStatus() == AccountStatus.CANCELLED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", ALREADY_CANCELLED);
        }
        if (account.getStatus() == AccountStatus.VOIDED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", ALREADY_VOIDED);
        }
        if (account.getStatus() != AccountStatus.PAYMENT_REQUESTED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "CLOSE_NOT_REQUESTED", CLOSE_NOT_REQUESTED);
        }
        // El cobro exige caja abierta (RN-11, E8). Se bloquea el turno después de la cuenta: orden cuenta -> turno,
        // el mismo de siempre; el cierre de caja solo toma el turno, así que un cobro y un cierre se serializan.
        CashSession cash = cashSessions.lockOpen()
                .orElseThrow(() -> BusinessException.coded(HttpStatus.FORBIDDEN, "CASH_CLOSED", CASH_CLOSED));
        // Un turno de una jornada anterior no admite cobros (RN-18). La hora se lee ya con los bloqueos tomados.
        staleShift.requirePayable(cash);
        if (account.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_ACCOUNT", STALE_ACCOUNT);
        }
        List<CommandItem> all = items.findByAccountIdOrderByIdAsc(accountId);
        long pending = all.stream().filter(i -> i.getStatus() != ItemStatus.DELIVERED && i.getStatus() != ItemStatus.CANCELLED)
                .count();
        if (pending > 0) {
            throw new BusinessException(HttpStatus.CONFLICT, UNDELIVERED_ITEMS,
                    Map.of("code", "UNDELIVERED_ITEMS", "pendingItems", pending));
        }
        List<PaymentLine> paymentLines = validateLines(lines);
        long total = all.stream().mapToLong(CommandItem::subtotal).sum();
        long paid = lines.stream().mapToLong(Line::amount).sum();
        if (paid != total) {
            throw new BusinessException(HttpStatus.CONFLICT, PAYMENT_MISMATCH,
                    Map.of("code", "PAYMENT_MISMATCH", "total", total, "paid", paid));
        }
        account.close(clock.instant());
        Payment payment = new Payment(accountId, total, idempotencyKey, cashierId, account.getClosedAt(),
                cash.getId(), paymentLines);
        try {
            payment = payments.saveAndFlush(payment);
        } catch (DataIntegrityViolationException e) {
            // Solo ocurre si alguien se saltó el bloqueo de la cuenta: ganó UNIQUE(account_id).
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", ALREADY_CLOSED);
        }
        return new Receipt(payment, account);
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
            if (!seen.add(line.method())) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, METHOD_REPEATED);
            }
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
