package co.mongui.gestion.corrections.application;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.ItemCancellationService;
import co.mongui.gestion.accounts.application.RealtimeEvents;
import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.accounts.infrastructure.LiveItemRow;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.cash.domain.CashMovementType;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.domain.CashSessionStatus;
import co.mongui.gestion.cash.infrastructure.CashMovementRepository;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.corrections.application.CorrectionAuditWriter.Kind;
import co.mongui.gestion.inventory.application.SaleStockService;
import co.mongui.gestion.payments.domain.Payment;
import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/**
 * Correcciones del administrador sobre datos ya registrados. Ninguna borra filas: anulan con un estado y dejan una fila
 * de auditoría (quién, cuándo, qué, antes, después y motivo) en la misma transacción. El stock nunca se edita: lo que
 * se repone es un movimiento {@code SALE_REVERSAL} nuevo, a través de {@link SaleStockService#restore}.
 *
 * <p>Orden de bloqueos: cuenta, luego plato (quitar producto) o turno de caja (anular cobro), el mismo del cobro y de la
 * cancelación, así que una corrección no se cruza con ellos. Anular una caja solo toma el turno.
 */
@Service
public class CorrectionService {

    public static final int REASON_MIN = 10;
    public static final int REASON_MAX = 200;
    public static final String REASON_REQUIRED = "Indica el motivo de la corrección (entre 10 y 200 caracteres).";
    public static final String STALE_ACCOUNT = "La cuenta cambió mientras la revisabas. Actualiza e inténtalo de nuevo.";
    public static final String STALE_CASH = "La caja cambió mientras la revisabas. Actualiza e inténtalo de nuevo.";
    public static final String NOT_PAID = "Solo se anula una cuenta ya cobrada.";
    public static final String ALREADY_VOIDED = "La cuenta ya estaba anulada.";
    public static final String CASH_SESSION_CLOSED = "El cobro pertenece a una caja ya cerrada: el cierre ya contó ese efectivo, así que no se puede anular.";
    public static final String CASH_ALREADY_VOIDED = "La caja ya estaba anulada.";
    public static final String CASH_HAS_PAYMENTS = "La caja tiene cobros activos: anula primero esos cobros.";

    /** Resultado de quitar un producto. */
    public record ItemRemoved(long itemId, long accountId, long accountVersion, long accountTotal, boolean restocked) {
    }

    /** Resultado de anular una cuenta cobrada. */
    public record AccountVoided(long accountId, long ticketNumber, long paymentId, long total, int restockedItems) {
    }

    /** Resultado de anular una caja. */
    public record CashVoided(long cashSessionId, int voidedMovements) {
    }

    private final AccountRepository accounts;
    private final CommandItemRepository items;
    private final PaymentRepository payments;
    private final CashSessionRepository cashSessions;
    private final CashMovementRepository cashMovements;
    private final DiningTableRepository tables;
    private final ItemCancellationService cancellation;
    private final SaleStockService stock;
    private final CorrectionAuditWriter audit;
    private final RealtimeEvents realtime;
    private final Clock clock;

    public CorrectionService(AccountRepository accounts, CommandItemRepository items, PaymentRepository payments,
            CashSessionRepository cashSessions, CashMovementRepository cashMovements, DiningTableRepository tables,
            ItemCancellationService cancellation, SaleStockService stock, CorrectionAuditWriter audit,
            RealtimeEvents realtime, Clock clock) {
        this.accounts = accounts;
        this.items = items;
        this.payments = payments;
        this.cashSessions = cashSessions;
        this.cashMovements = cashMovements;
        this.tables = tables;
        this.cancellation = cancellation;
        this.stock = stock;
        this.audit = audit;
        this.realtime = realtime;
        this.clock = clock;
    }

    public static final String ABONO_OF_FINISHED_ACCOUNT = "La cuenta ya terminó: para deshacer su cobro, anula la cuenta completa.";
    public static final String ABONO_ALREADY_VOIDED = "El abono ya está anulado.";
    public static final String NO_ABONOS = "La cuenta no tiene abonos: libera la mesa.";
    public static final String PAID_EXCEEDS_DELIVERED = "Los abonos superan lo entregado: anula un abono o marca el plato como entregado.";

    /** Quita un producto de una cuenta abierta o con cierre solicitado, en cualquier estado del plato. */
    @Transactional
    public ItemRemoved removeItem(long itemId, long expectedVersion, boolean restock, String rawReason, long adminId) {
        String reason = reason(rawReason);
        ItemCancellationService.Removed r = cancellation.removeForCorrection(itemId, expectedVersion, restock, adminId);
        long totalAfter = items.findByAccountIdOrderByIdAsc(r.accountId()).stream().mapToLong(CommandItem::subtotal).sum();
        Map<String, Object> before = new LinkedHashMap<>();
        before.put("itemId", r.itemId());
        before.put("product", r.productName());
        before.put("quantity", r.quantity());
        before.put("subtotal", r.subtotal());
        before.put("itemStatus", r.previousStatus().name());
        before.put("accountId", r.accountId());
        before.put("ticket", r.ticketNumber());
        before.put("table", tableNumber(r.tableId()));
        before.put("accountVersion", r.accountVersionBefore());
        before.put("accountTotal", totalAfter + r.subtotal());
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("itemStatus", ItemStatus.CANCELLED.name());
        after.put("restockRequested", restock);
        after.put("restocked", r.restocked());
        after.put("accountVersion", r.accountVersionAfter());
        after.put("accountTotal", totalAfter);
        audit.record(Kind.ITEM_REMOVED, adminId, "COMMAND_ITEM", r.itemId(), reason, before, after);
        return new ItemRemoved(r.itemId(), r.accountId(), r.accountVersionAfter(), totalAfter, r.restocked());
    }

    /** Lo anulado al deshacer un abono y el saldo que vuelve a quedar. */
    public record AbonoVoided(long paymentId, long accountId, long amount, long balance, long accountVersion) {
    }

    /** Cuenta abonada que el administrador cerró; {@code amount} es lo entregado que quedó sin cobrar (puede ser 0). */
    public record WrittenOff(long accountId, long ticketNumber, long amount, long paid, int cancelledItems,
            String accountStatus) {
    }

    /**
     * Anula un abono de una cuenta viva: sale de las ventas y del efectivo de su caja, y el saldo sube. La caja del
     * abono debe seguir abierta. El de una cuenta ya cerrada no se anula suelto: se anula la cuenta.
     */
    @Transactional
    public AbonoVoided voidPayment(long paymentId, long expectedVersion, String rawReason, long adminId) {
        String reason = reason(rawReason);
        Long accountId = payments.findAccountId(paymentId)
                .orElseThrow(() -> BusinessException.notFound("No existe el abono."));
        Account account = accounts.lockById(accountId).orElseThrow();
        if (!account.isLive()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", ABONO_OF_FINISHED_ACCOUNT);
        }
        if (account.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_ACCOUNT", STALE_ACCOUNT);
        }
        Payment payment = payments.findById(paymentId).orElseThrow();
        if (payment.isVoided()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "PAYMENT_ALREADY_VOIDED", ABONO_ALREADY_VOIDED);
        }
        requireOpenCash(List.of(payment));
        long total = items.findByAccountIdOrderByIdAsc(accountId).stream().mapToLong(CommandItem::subtotal).sum();
        long paidBefore = payments.activeTotal(accountId);
        long versionBefore = account.getVersion();
        payment.voidPayment(clock.instant(), adminId);
        account.registerCorrection();
        long balance = total - paidBefore + payment.getTotal();
        Map<String, Object> before = new LinkedHashMap<>();
        before.put("accountId", accountId);
        before.put("ticket", account.getTicketNumber());
        before.put("table", tableNumber(account.getTableId()));
        before.put("paymentId", payment.getId());
        before.put("paymentStatus", "ACTIVE");
        before.put("total", payment.getTotal());
        before.put("methods", payment.getLines().stream().map(l -> l.getMethodCode()).toList());
        before.put("cashSessionId", payment.getCashSessionId());
        before.put("balance", total - paidBefore);
        before.put("accountVersion", versionBefore);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("paymentStatus", "VOIDED");
        after.put("balance", balance);
        after.put("accountVersion", account.getVersion());
        audit.record(Kind.PARTIAL_PAYMENT_VOIDED, adminId, "PAYMENT", payment.getId(), reason, before, after);
        return new AbonoVoided(payment.getId(), accountId, payment.getTotal(), balance, account.getVersion());
    }

    /**
     * Cierra una cuenta abonada que no se va a terminar de cobrar y libera la mesa. Lo no cobrado es lo entregado menos
     * los abonos: no es venta ni efectivo, y los abonos siguen siendo recaudo. Los platos sin entregar se cancelan como
     * al liberar una mesa (vuelve el stock de lo que no se preparó). Si los abonos cubren justo lo entregado la cuenta
     * queda cobrada ({@code CLOSED}); si superan lo entregado se rechaza sin cambiar nada.
     */
    @Transactional
    public WrittenOff writeOff(long accountId, long expectedVersion, String rawReason, long adminId) {
        String reason = reason(rawReason);
        Account account = accounts.lockById(accountId)
                .orElseThrow(() -> BusinessException.notFound("No existe la cuenta."));
        if (!account.isLive()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", ABONO_OF_FINISHED_ACCOUNT);
        }
        if (account.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_ACCOUNT", STALE_ACCOUNT);
        }
        long paid = payments.activeTotal(accountId);
        if (paid == 0) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "NO_ACTIVE_PAYMENTS", NO_ABONOS);
        }
        List<LiveItemRow> live = items.findLiveRows(accountId);
        long delivered = live.stream().filter(r -> r.status() == ItemStatus.DELIVERED).mapToLong(LiveItemRow::subtotal)
                .sum();
        // Se comprueba antes de cancelar nada: un plato solo puede pasar a entregado, así que la diferencia no empeora.
        if (paid > delivered) {
            throw new BusinessException(HttpStatus.CONFLICT, PAID_EXCEEDS_DELIVERED, Map.of("code",
                    "PAID_EXCEEDS_DELIVERED", "delivered", delivered, "paid", paid, "difference", paid - delivered));
        }
        long total = live.stream().mapToLong(LiveItemRow::subtotal).sum();
        String statusBefore = account.getStatus().name();
        long versionBefore = account.getVersion();
        int cancelled = 0;
        long balance = -paid;
        for (LiveItemRow row : live) {
            if (row.status() == ItemStatus.DELIVERED) {
                balance += row.subtotal();
                continue;
            }
            CommandItem item = cancellation.cancelForRelease(account, row.id(), adminId);
            if (item.getStatus() == ItemStatus.CANCELLED) {
                cancelled++;
            } else {
                // Se entregó mientras esperábamos su bloqueo.
                balance += item.subtotal();
            }
        }
        if (balance == 0) {
            account.closeAsPaid(clock.instant());
        } else {
            account.writeOff(clock.instant(), balance);
        }
        int table = tableNumber(account.getTableId());
        Map<String, Object> before = new LinkedHashMap<>();
        before.put("accountStatus", statusBefore);
        before.put("ticket", account.getTicketNumber());
        before.put("table", table);
        before.put("accountTotal", total);
        before.put("paid", paid);
        before.put("accountVersion", versionBefore);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("accountStatus", account.getStatus().name());
        after.put("writtenOff", balance);
        after.put("cancelledItems", cancelled);
        after.put("accountVersion", account.getVersion());
        audit.record(Kind.BALANCE_WRITTEN_OFF, adminId, "ACCOUNT", accountId, reason, before, after);
        realtime.tableReleased(account.getTableId(), table, accountId, account.getWaiterId());
        return new WrittenOff(accountId, account.getTicketNumber(), balance, paid, cancelled,
                account.getStatus().name());
    }

    /** Todas las cajas de estos pagos abiertas (bloqueadas en orden de id); si una cerró no se anula ninguno. */
    private void requireOpenCash(List<Payment> list) {
        list.stream().map(Payment::getCashSessionId).filter(java.util.Objects::nonNull).distinct().sorted().forEach(id -> {
            if (cashSessions.lockById(id).orElseThrow().getStatus() != CashSessionStatus.OPEN) {
                throw BusinessException.coded(HttpStatus.CONFLICT, "CASH_SESSION_CLOSED", CASH_SESSION_CLOSED);
            }
        });
    }

    /**
     * Anula una cuenta cobrada: la cuenta y su pago pasan a {@code VOIDED}. El pago sale de las ventas, de los informes
     * y del efectivo esperado de su caja. Si esa caja ya cerró, 409 {@code CASH_SESSION_CLOSED}: el cierre ya cuadró ese
     * efectivo. Con {@code restock}, los platos con descuento sin reversa reciben su {@code SALE_REVERSAL}.
     */
    @Transactional
    public AccountVoided voidAccount(long accountId, long expectedVersion, boolean restock, String rawReason, long adminId) {
        String reason = reason(rawReason);
        Account account = accounts.lockById(accountId)
                .orElseThrow(() -> BusinessException.notFound("No existe la cuenta."));
        if (account.getStatus() == AccountStatus.VOIDED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_ALREADY_VOIDED", ALREADY_VOIDED);
        }
        if (account.getStatus() != AccountStatus.CLOSED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_PAID", NOT_PAID);
        }
        if (account.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_ACCOUNT", STALE_ACCOUNT);
        }
        List<Payment> paid = payments.findByAccountIdOrderByIdAsc(accountId).stream().filter(x -> !x.isVoided()).toList();
        if (paid.isEmpty()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_PAID", NOT_PAID);
        }
        requireOpenCash(paid);
        Payment payment = paid.get(paid.size() - 1);
        long paidTotal = paid.stream().mapToLong(Payment::getTotal).sum();
        List<CommandItem> live = items.findByAccountIdOrderByIdAsc(accountId).stream()
                .filter(i -> i.getStatus() != ItemStatus.CANCELLED).toList();
        Instant now = clock.instant();
        int restocked = 0;
        if (restock) {
            for (CommandItem item : live) {
                if (stock.restore(item.getId(), adminId, now)) {
                    restocked++;
                }
            }
        }
        long versionBefore = account.getVersion();
        paid.forEach(x -> x.voidPayment(now, adminId));
        account.voidPaid();
        Map<String, Object> before = new LinkedHashMap<>();
        before.put("accountStatus", AccountStatus.CLOSED.name());
        before.put("ticket", account.getTicketNumber());
        before.put("table", tableNumber(account.getTableId()));
        before.put("paymentId", payment.getId());
        before.put("paymentStatus", "ACTIVE");
        before.put("total", paidTotal);
        before.put("methods", paid.stream().flatMap(x -> x.getLines().stream()).map(l -> l.getMethodCode()).distinct().toList());
        before.put("cashSessionId", payment.getCashSessionId());
        if (paid.size() > 1) {
            before.put("paymentIds", paid.stream().map(Payment::getId).toList());
        }
        before.put("accountVersion", versionBefore);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("accountStatus", AccountStatus.VOIDED.name());
        after.put("paymentStatus", "VOIDED");
        after.put("restockRequested", restock);
        after.put("restockedItems", restocked);
        after.put("accountVersion", account.getVersion());
        audit.record(Kind.ACCOUNT_VOIDED, adminId, "ACCOUNT", accountId, reason, before, after);
        realtime.accountVoided(accountId, account.getTableId());
        return new AccountVoided(accountId, account.getTicketNumber(), payment.getId(), paidTotal, restocked);
    }

    /** Anula una caja sin cobros activos y sus movimientos; la app queda sin caja abierta si era la abierta. */
    @Transactional
    public CashVoided voidCashSession(long cashSessionId, long expectedVersion, String rawReason, long adminId) {
        String reason = reason(rawReason);
        CashSession session = cashSessions.lockById(cashSessionId)
                .orElseThrow(() -> BusinessException.notFound("No existe el turno de caja."));
        if (session.getStatus() == CashSessionStatus.VOIDED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "CASH_ALREADY_VOIDED", CASH_ALREADY_VOIDED);
        }
        if (session.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_CASH_SESSION", STALE_CASH);
        }
        long activePayments = cashSessions.countActivePayments(cashSessionId);
        if (activePayments > 0) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "CASH_SESSION_HAS_PAYMENTS", CASH_HAS_PAYMENTS);
        }
        long cashIn = cashMovements.sumBySessionAndType(cashSessionId, CashMovementType.IN);
        long cashOut = cashMovements.sumBySessionAndType(cashSessionId, CashMovementType.OUT);
        Map<String, Object> before = new LinkedHashMap<>();
        before.put("status", session.getStatus().name());
        before.put("openingAmount", session.getOpeningAmount());
        before.put("cashIn", cashIn);
        before.put("cashOut", cashOut);
        before.put("openedAt", session.getOpenedAt().toString());
        before.put("version", session.getVersion());
        Instant now = clock.instant();
        session.voidSession(adminId, now);
        // Se escribe la caja primero: el UPDATE lleva la versión, y si no afecta ninguna fila Hibernate lanza y todo se revierte.
        cashSessions.flush();
        int voided = cashMovements.voidBySession(cashSessionId, now);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("status", CashSessionStatus.VOIDED.name());
        after.put("voidedMovements", voided);
        audit.record(Kind.CASH_SESSION_VOIDED, adminId, "CASH_SESSION", cashSessionId, reason, before, after);
        realtime.cashSessionVoided(cashSessionId);
        return new CashVoided(cashSessionId, voided);
    }

    /** El motivo es obligatorio en toda corrección: recortado, de 10 a 200 caracteres. */
    static String reason(String raw) {
        String text = raw == null ? "" : raw.trim();
        if (text.length() < REASON_MIN || text.length() > REASON_MAX) {
            String message = text.isEmpty() ? REASON_REQUIRED
                    : text.length() < REASON_MIN ? "El motivo debe tener al menos " + REASON_MIN + " caracteres (tiene " + text.length() + ")."
                    : "El motivo admite hasta " + REASON_MAX + " caracteres (tiene " + text.length() + ").";
            throw BusinessException.coded(HttpStatus.BAD_REQUEST, "REASON_REQUIRED", message);
        }
        return text;
    }

    private int tableNumber(Long tableId) {
        return tables.findById(tableId).map(DiningTable::getNumber).orElse(0);
    }
}
