package co.mongui.gestion.accounts.application;

import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.domain.TableReleaseAudit;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.LiveItemRow;
import co.mongui.gestion.accounts.infrastructure.TableReleaseAuditRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.application.TableService;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.Role;

/**
 * Liberar una mesa: la cuenta viva pasa a {@code CANCELLED} y la mesa queda libre, sin cobro y con auditoría.
 *
 * <p>Orden de las comprobaciones: el rol de {@code force} (403) y el motivo (400) se validan antes de tocar la base;
 * luego la mesa existe (404) y tiene una cuenta viva (409 {@code TABLE_NOT_OCCUPIED}); con la cuenta bloqueada
 * ({@code PESSIMISTIC_WRITE}), la versión coincide con {@code expectedVersion} (409 {@code STALE_ACCOUNT}) y, si tiene
 * pedidos, {@code force} es verdadero (409 {@code TABLE_HAS_ORDERS}). Pedidos son los platos no cancelados.
 *
 * <p>Con {@code force} se cancelan los platos no entregados con {@link ItemCancellationService} (repone el stock y avisa
 * a cocina) y los entregados quedan registrados en la auditoría como no cobrados. Nunca se borra un pedido, un pago ni
 * un movimiento de inventario. Orden de bloqueos: cuenta y luego platos, el de {@link ItemCancellationService}.
 */
@Service
public class TableReleaseService {

    public static final String HAS_ORDERS = "La mesa tiene pedidos sin cobrar";
    public static final String NOT_OCCUPIED = "La mesa no tiene una cuenta abierta.";
    public static final String STALE = "La cuenta cambió mientras la revisabas. Actualiza e inténtalo de nuevo.";
    public static final String FORCE_ADMIN_ONLY = "Solo un administrador puede liberar una mesa con pedidos sin cobrar.";
    public static final String REASON_REQUIRED = "Indica el motivo para liberar una mesa con pedidos.";
    public static final int REASON_MAX = 200;
    public static final String HAS_PAYMENTS = "La cuenta tiene abonos: anúlalos o ciérrala con saldo no cobrado.";

    /** Resultado de la liberación. {@code deliveredUnpaidTotal} es el valor de lo entregado y no cobrado. */
    public record Released(long accountId, long ticketNumber, long tableId, int tableNumber, boolean forced,
            int cancelledItems, int deliveredUnpaidItems, long deliveredUnpaidTotal) {
    }

    private final AccountRepository accounts;
    private final CommandItemRepository items;
    private final DiningTableRepository tables;
    private final TableReleaseAuditRepository audits;
    private final ItemCancellationService cancellation;
    private final RealtimeEvents realtime;
    private final Clock clock;

    public TableReleaseService(AccountRepository accounts, CommandItemRepository items, DiningTableRepository tables,
            TableReleaseAuditRepository audits, ItemCancellationService cancellation, RealtimeEvents realtime,
            Clock clock, PaymentRepository payments) {
        this.accounts = accounts;
        this.items = items;
        this.tables = tables;
        this.audits = audits;
        this.cancellation = cancellation;
        this.realtime = realtime;
        this.clock = clock;
        this.payments = payments;
    }

    private final PaymentRepository payments;

    @Transactional
    public Released release(long tableId, long expectedVersion, boolean force, String rawReason, long userId, Role role) {
        if (force && role != Role.ADMIN) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "FORCE_ADMIN_ONLY", FORCE_ADMIN_ONLY);
        }
        String reason = rawReason == null || rawReason.isBlank() ? null : rawReason.trim();
        if (force && reason == null) {
            throw BusinessException.coded(HttpStatus.BAD_REQUEST, "REASON_REQUIRED", REASON_REQUIRED);
        }
        if (reason != null && reason.length() > REASON_MAX) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "El motivo admite hasta " + REASON_MAX + " caracteres.");
        }
        DiningTable table = tables.findById(tableId).orElseThrow(() -> BusinessException.notFound(TableService.NOT_FOUND));
        // Solo el id: la cuenta se carga una vez, ya bloqueada, para no leer un estado viejo en caché.
        Long accountId = accounts.findNotClosedIdByTable(tableId)
                .orElseThrow(() -> BusinessException.coded(HttpStatus.CONFLICT, "TABLE_NOT_OCCUPIED", NOT_OCCUPIED));
        Account account = accounts.lockById(accountId).orElseThrow();
        // Con la cuenta bloqueada puede haberla cobrado o liberado otra petición mientras esperábamos.
        if (!account.isLive()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "TABLE_NOT_OCCUPIED", NOT_OCCUPIED);
        }
        if (account.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_ACCOUNT", STALE);
        }
        if (payments.activeTotal(accountId) > 0) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_HAS_PAYMENTS", HAS_PAYMENTS);
        }
        List<LiveItemRow> orders = items.findLiveRows(accountId);
        if (!orders.isEmpty() && !force) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "TABLE_HAS_ORDERS", HAS_ORDERS);
        }
        int cancelled = 0;
        int deliveredItems = 0;
        long deliveredTotal = 0;
        for (LiveItemRow row : orders) {
            if (row.status() == ItemStatus.DELIVERED) {
                deliveredItems++;
                deliveredTotal += row.subtotal();
                continue;
            }
            CommandItem item = cancellation.cancelForRelease(account, row.id(), userId);
            if (item.getStatus() == ItemStatus.DELIVERED) {
                deliveredItems++;
                deliveredTotal += item.subtotal();
            } else {
                cancelled++;
            }
        }
        Instant now = clock.instant();
        account.release(now);
        audits.save(new TableReleaseAudit(account, userId, now, reason, !orders.isEmpty(), cancelled, deliveredItems,
                deliveredTotal));
        realtime.tableReleased(tableId, table.getNumber(), accountId, account.getWaiterId());
        return new Released(accountId, account.getTicketNumber(), tableId, table.getNumber(), !orders.isEmpty(),
                cancelled, deliveredItems, deliveredTotal);
    }
}
