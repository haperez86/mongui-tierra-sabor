package co.mongui.gestion.accounts.application;

import java.time.Clock;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.Role;

/**
 * Cancelación de un plato (E5-7). Orden de las comprobaciones: el plato existe (404); con la cuenta bloqueada, quien
 * cancela como mesero es su responsable ({@code 403 NOT_RESPONSIBLE}) y la cuenta está {@code OPEN} ({@code 409
 * ACCOUNT_NOT_OPEN}, para cualquier rol); con el plato bloqueado, no está {@code DELIVERED} ni {@code CANCELLED}
 * ({@code 403 TRANSITION_NOT_ALLOWED}) y, si cancela el mesero, sigue {@code PENDING} ({@code 409 REQUIRES_APPROVAL}).
 *
 * <p>Orden de bloqueos: cuenta y luego plato, el mismo de {@link CommandService} y {@link ItemStatusService}, así que
 * una cancelación no se cruza con una comanda, un cierre ni un cambio de estado. No repone stock (4B).
 */
@Service
public class ItemCancellationService {

    public static final String NOT_CANCELLABLE = "Un plato entregado o cancelado ya no se puede cancelar.";
    public static final String REQUIRES_APPROVAL = "El plato ya salió de pendiente: solo un administrador lo cancela.";

    /** Plato cancelado y la versión de la cuenta tras la cancelación. */
    public record Cancelled(long id, ItemStatus status, long accountVersion) {
    }

    private final CommandItemRepository items;
    private final AccountRepository accounts;
    private final ApplicationEventPublisher events;
    private final RealtimeEvents realtime;
    private final ItemAlerts alerts;
    private final Clock clock;

    public ItemCancellationService(CommandItemRepository items, AccountRepository accounts,
            ApplicationEventPublisher events, RealtimeEvents realtime, ItemAlerts alerts, Clock clock) {
        this.items = items;
        this.accounts = accounts;
        this.events = events;
        this.realtime = realtime;
        this.alerts = alerts;
        this.clock = clock;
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
        item.cancel(clock.instant(), userId);
        account.registerCancellation();
        // Un plato READY cancelado descarta su notificación sin pasar a ATTENDED: las consultas de notificaciones y de
        // "Listos" ya excluyen los platos CANCELLED, así que no hay estado que cambiar (Q2).
        events.publishEvent(new ItemCancelledEvent(item.getId(), item.getCommandId(), accountId));
        realtime.itemCancelled(item.getId(), account.getTableId(), account.getWaiterId());
        // Con el plato fuera, los restantes pueden haber quedado todos listos: resumen "comanda completa" (E6-6).
        alerts.commandProgress(item.getCommandId(), accountId);
        return new Cancelled(item.getId(), item.getStatus(), account.getVersion());
    }
}
