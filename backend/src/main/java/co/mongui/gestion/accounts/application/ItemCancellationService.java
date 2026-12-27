package co.mongui.gestion.accounts.application;

import java.time.Clock;
import java.time.Instant;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.inventory.application.SaleStockService;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.Role;

/**
 * Cancelación de un plato (E5-7). Orden de las comprobaciones: el plato existe (404); con la cuenta bloqueada, quien
 * cancela como mesero es su responsable ({@code 403 NOT_RESPONSIBLE}) y la cuenta está {@code OPEN} ({@code 409
 * ACCOUNT_NOT_OPEN}, para cualquier rol); con el plato bloqueado, no está {@code DELIVERED} ni {@code CANCELLED}
 * ({@code 403 TRANSITION_NOT_ALLOWED}) y, si cancela el mesero, sigue {@code PENDING} ({@code 409 REQUIRES_APPROVAL}).
 *
 * <p>Orden de bloqueos: cuenta y luego plato, el mismo de {@link CommandService} y {@link ItemStatusService}, así que
 * una cancelación no se cruza con una comanda, un cierre ni un cambio de estado. Fase 4B: cancelar un plato {@code PENDING} repone en la misma transacción lo que se descontó al enviarlo; una bebida de venta
 * directa (sin cocina) {@code READY} y sin entregar también repone. Un plato de cocina que ya salió de pendiente (solo lo
 * cancela un administrador) no repone, porque los ingredientes ya se usaron. Un plato {@code DELIVERED} no se cancela.
 */
@Service
public class ItemCancellationService {

    public static final String NOT_CANCELLABLE = "Un plato entregado o cancelado ya no se puede cancelar.";
    public static final String ACCOUNT_NOT_REMOVABLE = "Solo se quitan platos de una cuenta abierta o con cierre solicitado. Para una cuenta cobrada, anula el cobro.";
    public static final String STALE_ACCOUNT = "La cuenta cambió mientras la revisabas. Actualiza e inténtalo de nuevo.";
    public static final String ITEM_ALREADY_CANCELLED = "El plato ya estaba cancelado.";
    public static final String BELOW_PAID_AMOUNT = "No se puede quitar: el total quedaría por debajo de lo ya abonado.";
    public static final String REQUIRES_APPROVAL = "El plato ya salió de pendiente: solo un administrador lo cancela.";

    /** Plato cancelado y la versión de la cuenta tras la cancelación. */
    public record Cancelled(long id, ItemStatus status, long accountVersion) {
    }

    private final CommandItemRepository items;
    private final AccountRepository accounts;
    private final ApplicationEventPublisher events;
    private final RealtimeEvents realtime;
    private final ItemAlerts alerts;
    private final SaleStockService stock;
    private final Clock clock;

    private final PaymentRepository payments;

    public ItemCancellationService(CommandItemRepository items, AccountRepository accounts,
            ApplicationEventPublisher events, RealtimeEvents realtime, ItemAlerts alerts, SaleStockService stock, Clock clock, PaymentRepository payments) {
        this.items = items;
        this.accounts = accounts;
        this.events = events;
        this.realtime = realtime;
        this.alerts = alerts;
        this.stock = stock;
        this.clock = clock;
        this.payments = payments;
    }

    @Transactional
    public Cancelled cancel(long itemId, long userId, Role role) {
        // Solo el id de la cuenta: el plato se carga una vez, ya bloqueado, para no leer un estado viejo en caché.
        Long accountId = items.findAccountId(itemId).orElseThrow(() -> BusinessException.notFound(ItemStatusService.NOT_FOUND));
        Account account = accounts.lockById(accountId).orElseThrow();
        if (role == Role.WAITER && !account.isResponsible(userId)) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE", AccountService.NOT_RESPONSIBLE);
        }
        if (account.getStatus() != AccountStatus.OPEN) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", AccountService.NOT_OPEN);
        }
        CommandItem item = items.lockById(itemId).orElseThrow(() -> BusinessException.notFound(ItemStatusService.NOT_FOUND));
        if (item.getStatus() == ItemStatus.DELIVERED || item.getStatus() == ItemStatus.CANCELLED) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "TRANSITION_NOT_ALLOWED", NOT_CANCELLABLE);
        }
        if (role == Role.WAITER && item.getStatus() != ItemStatus.PENDING) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "REQUIRES_APPROVAL", REQUIRES_APPROVAL);
        }
        requireTotalCoversPayments(accountId, item);
        Instant now = clock.instant();
        applyCancellation(item, userId, now);
        account.registerCancellation();
        // Un plato READY cancelado descarta su notificación sin pasar a ATTENDED: las consultas de notificaciones y de
        // "Listos" ya excluyen los platos CANCELLED, así que no hay estado que cambiar (Q2).
        events.publishEvent(new ItemCancelledEvent(item.getId(), item.getCommandId(), accountId));
        realtime.itemCancelled(item.getId(), account.getTableId(), account.getWaiterId());
        // Con el plato fuera, los restantes pueden haber quedado todos listos: resumen "comanda completa" (E6-6).
        alerts.commandProgress(item.getCommandId(), accountId);
        return new Cancelled(item.getId(), item.getStatus(), account.getVersion());
    }

    /** El total sin este plato no puede quedar por debajo de lo abonado. Con la cuenta ya bloqueada. */
    private void requireTotalCoversPayments(long accountId, CommandItem item) {
        long paid = payments.activeTotal(accountId);
        if (paid == 0) {
            return;
        }
        long total = items.findByAccountIdOrderByIdAsc(accountId).stream().mapToLong(CommandItem::subtotal).sum();
        if (total - item.subtotal() < paid) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "BELOW_PAID_AMOUNT", BELOW_PAID_AMOUNT);
        }
    }

    /** Plato quitado por corrección: lo que había antes, si se repuso stock y la versión de la cuenta tras el cambio. */
    public record Removed(long itemId, long accountId, long ticketNumber, long tableId, String productName, int quantity,
            long subtotal, ItemStatus previousStatus, boolean restocked, long accountVersionBefore, long accountVersionAfter) {
    }

    /**
     * Quita un plato por corrección de un administrador (módulo Correcciones). A diferencia de {@link #cancel}, admite
     * un plato en cualquier estado, incluido {@code DELIVERED}, y una cuenta {@code OPEN} o {@code PAYMENT_REQUESTED};
     * una cuenta cobrada no (para eso está anular el cobro). Mismo orden de bloqueos: cuenta y luego plato.
     *
     * <p>El plato no se borra: queda {@code CANCELLED} y deja de contar en el total (la versión de la cuenta sube).
     * El stock se repone solo si {@code restock} y existen movimientos {@code SALE} sin reversa. Cocina y el mesero
     * reciben {@code kds.item.cancelled}; el resumen "comanda completa" se reevalúa si el plato aún no estaba listo.
     *
     * @throws co.mongui.gestion.shared.error.BusinessException 404 plato; 409 {@code ACCOUNT_NOT_REMOVABLE},
     *         {@code STALE_ACCOUNT}, {@code ITEM_ALREADY_CANCELLED}
     */
    @Transactional
    public Removed removeForCorrection(long itemId, long expectedVersion, boolean restock, long userId) {
        Long accountId = items.findAccountId(itemId).orElseThrow(() -> BusinessException.notFound(ItemStatusService.NOT_FOUND));
        Account account = accounts.lockById(accountId).orElseThrow();
        if (!account.isLive()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_REMOVABLE", ACCOUNT_NOT_REMOVABLE);
        }
        if (account.getVersion() != expectedVersion) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_ACCOUNT", STALE_ACCOUNT);
        }
        CommandItem item = items.lockById(itemId).orElseThrow(() -> BusinessException.notFound(ItemStatusService.NOT_FOUND));
        if (item.getStatus() == ItemStatus.CANCELLED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ITEM_ALREADY_CANCELLED", ITEM_ALREADY_CANCELLED);
        }
        requireTotalCoversPayments(accountId, item);
        ItemStatus previous = item.getStatus();
        long subtotal = item.subtotal();
        long versionBefore = account.getVersion();
        Instant now = clock.instant();
        item.removeByCorrection(now, userId);
        boolean restocked = restock && stock.restore(item.getId(), userId, now);
        account.registerCorrection();
        events.publishEvent(new ItemCancelledEvent(item.getId(), item.getCommandId(), accountId));
        realtime.itemCancelled(item.getId(), account.getTableId(), account.getWaiterId());
        if (previous == ItemStatus.PENDING || previous == ItemStatus.IN_PREPARATION) {
            alerts.commandProgress(item.getCommandId(), accountId);
        }
        return new Removed(item.getId(), accountId, account.getTicketNumber(), account.getTableId(), item.getProductName(),
                item.getQuantity(), subtotal, previous, restocked, versionBefore, account.getVersion());
    }

    /**
     * Cancela un plato no entregado como parte de liberar la mesa (solo un administrador, con la cuenta ya bloqueada
     * por {@link TableReleaseService}). Hace lo mismo que {@link #cancel}: repone el stock del plato que no se preparó
     * y avisa a cocina y al mesero ({@code kds.item.cancelled}). Difiere en dos cosas, a propósito: no exige la cuenta
     * {@code OPEN} (una {@code PAYMENT_REQUESTED} también se libera) ni sube su versión (la liberación la sube una vez
     * al cancelar la cuenta) y no evalúa el resumen "comanda completa", porque la comanda ya no se va a entregar.
     *
     * <p>Cocina y el mesero no toman el bloqueo de la cuenta: un plato puede pasar a entregado mientras se espera su
     * bloqueo. Entonces no se cancela y se devuelve tal cual ({@code DELIVERED}) para que quede como no cobrado.
     *
     * @return el plato, ya bloqueado: {@code CANCELLED} si lo cancelé, {@code DELIVERED} si ya estaba entregado
     */
    public CommandItem cancelForRelease(Account account, long itemId, long userId) {
        CommandItem item = items.lockById(itemId).orElseThrow(() -> BusinessException.notFound(ItemStatusService.NOT_FOUND));
        if (item.getStatus() == ItemStatus.DELIVERED || item.getStatus() == ItemStatus.CANCELLED) {
            return item;
        }
        applyCancellation(item, userId, clock.instant());
        events.publishEvent(new ItemCancelledEvent(item.getId(), item.getCommandId(), account.getId()));
        realtime.itemCancelled(item.getId(), account.getTableId(), account.getWaiterId());
        return item;
    }

    /**
     * Cancela el plato y, D2, repone el stock si aún no se preparó: PENDING, o una venta directa (sin cocina) que nació
     * READY y no se entregó. Un plato de cocina en preparación o listo ya usó sus ingredientes.
     */
    private void applyCancellation(CommandItem item, long userId, Instant now) {
        boolean restock = item.getStatus() == ItemStatus.PENDING
                || (item.getStatus() == ItemStatus.READY && !item.isRoutesToKitchen());
        item.cancel(now, userId);
        if (restock) {
            stock.restore(item.getId(), userId, now);
        }
    }
}
