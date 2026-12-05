package co.mongui.gestion.accounts.application;

import java.time.Clock;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.Role;

/**
 * Cambio de estado de un plato con solicitud condicional ({@code from} → {@code to}). Las únicas transiciones son
 * {@code PENDING → IN_PREPARATION} y {@code IN_PREPARATION → READY} (cocina) y {@code READY → DELIVERED} (el mesero
 * responsable de la cuenta). No hay retrocesos (DP-03) y la cancelación tiene su propio endpoint.
 *
 * <p>Orden de las comprobaciones: el plato existe (404), la transición pedida existe para el rol (403
 * {@code TRANSITION_NOT_ALLOWED}), quien entrega es el responsable (403 {@code NOT_RESPONSIBLE}) y, con el plato
 * bloqueado, su estado actual es {@code from} (409 {@code STALE_STATE}). Así, dos cambios simultáneos del mismo plato
 * dejan un solo ganador y el otro recibe {@code STALE_STATE}.
 */
@Service
public class ItemStatusService {

    public static final String NOT_FOUND = "El plato no existe.";
    public static final String TRANSITION_NOT_ALLOWED = "Tu perfil no puede hacer ese cambio de estado.";
    public static final String STALE_STATE = "El plato ya cambió de estado. Actualiza la pantalla.";

    /** Plato con su estado nuevo y, si pasó a {@code READY}, la notificación creada para el mesero. */
    public record Changed(long id, ItemStatus status, ItemAlerts.Created notification) {
    }

    private final CommandItemRepository items;
    private final AccountRepository accounts;
    private final ItemAlerts alerts;
    private final RealtimeEvents realtime;
    private final Clock clock;

    public ItemStatusService(CommandItemRepository items, AccountRepository accounts, ItemAlerts alerts,
            RealtimeEvents realtime, Clock clock) {
        this.items = items;
        this.accounts = accounts;
        this.alerts = alerts;
        this.realtime = realtime;
        this.clock = clock;
    }

    /** Quién puede hacer cada transición; {@code null} si la transición no existe. */
    static Role roleFor(ItemStatus from, ItemStatus to) {
        if (from == ItemStatus.PENDING && to == ItemStatus.IN_PREPARATION) {
            return Role.KITCHEN;
        }
        if (from == ItemStatus.IN_PREPARATION && to == ItemStatus.READY) {
            return Role.KITCHEN;
        }
        if (from == ItemStatus.READY && to == ItemStatus.DELIVERED) {
            return Role.WAITER;
        }
        return null;
    }

    @Transactional
    public Changed change(long itemId, ItemStatus from, ItemStatus to, long userId, Role role) {
        // Solo el id de la cuenta: el plato se carga una vez, ya bloqueado, para no leer un estado viejo en caché.
        Long accountId = items.findAccountId(itemId).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
        if (roleFor(from, to) != role) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "TRANSITION_NOT_ALLOWED", TRANSITION_NOT_ALLOWED);
        }
        if (to == ItemStatus.DELIVERED) {
            Account account = accounts.findById(accountId).orElseThrow();
            if (!account.isResponsible(userId)) {
                throw BusinessException.coded(HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE",
                        AccountService.NOT_RESPONSIBLE);
            }
        }
        CommandItem item = items.lockById(itemId).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
        if (item.getStatus() != from) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "STALE_STATE", STALE_STATE);
        }
        ItemAlerts.Created notification = null;
        switch (to) {
            case IN_PREPARATION -> item.startPreparation();
            case READY -> {
                item.markReady(clock.instant());
                // La notificación se crea en esta misma transacción: o se confirman las dos cosas o ninguna (RN-05).
                notification = alerts.itemReady(item, accountId);
            }
            default -> {
                item.markDelivered(clock.instant());
                alerts.itemDelivered(item.getId());
            }
        }
        if (to == ItemStatus.READY || to == ItemStatus.DELIVERED) {
            // Resumen "comanda completa": se evalúa con la comanda bloqueada, en esta misma transacción (E6-6).
            alerts.commandProgress(item.getCommandId(), accountId);
        }
        // Al pasar a READY el evento lleva el estado de la alerta recién creada (E6-5).
        ItemAlerts.AlertState alert = notification == null ? null
                : new ItemAlerts.AlertState(notification.status(), notification.recipient());
        realtime.itemUpdated(item.getId(), item.getStatus(), alert);
        return new Changed(item.getId(), item.getStatus(), notification);
    }
}
