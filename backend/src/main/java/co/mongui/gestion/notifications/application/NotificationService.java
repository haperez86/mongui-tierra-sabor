package co.mongui.gestion.notifications.application;

import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.ItemAlerts;
import co.mongui.gestion.accounts.application.RealtimeEvents;
import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.Command;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.CommandRepository;
import co.mongui.gestion.notifications.domain.Notification;
import co.mongui.gestion.notifications.domain.NotificationKind;
import co.mongui.gestion.notifications.domain.NotificationStatus;
import co.mongui.gestion.notifications.infrastructure.ItemAlertRow;
import co.mongui.gestion.notifications.infrastructure.NotificationRepository;
import co.mongui.gestion.notifications.infrastructure.ReadyItemRow;
import co.mongui.gestion.options.application.ItemOptionReader;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;
import tools.jackson.databind.ObjectMapper;

/**
 * Alertas de plato listo: crea la notificación en la transacción del cambio de estado (RN-05, una por plato), la
 * entrega por el canal una vez confirmada, y atiende la recuperación del mesero (pendientes, recepción, "Listos").
 */
@Service
public class NotificationService implements ItemAlerts {

    public static final String NOT_FOUND = "La notificación no existe.";
    static final String ITEM_READY_EVENT = "item.ready";
    static final String COMMAND_COMPLETE_EVENT = "command.complete";

    /** Copia de lo que mostraba la alerta; es el {@code payload} guardado. */
    record Snapshot(long itemId, int table, String product, int quantity, String note, long commandId, long accountId,
            Instant readyAt, List<ItemOptionView> options) {
    }

    /** Datos del evento {@code item.ready}: la copia más el id de la notificación (docs/06 §7.1). */
    public record ItemReadyData(long notificationId, long itemId, int table, String product, int quantity,
            String note, long commandId, long accountId, Instant readyAt, List<ItemOptionView> options) {
    }

    /** Plato listo del mesero con las opciones elegidas (congeladas al enviar). */
    public record ReadyItem(ReadyItemRow row, List<ItemOptionView> options) {
    }

    /** Copia de lo que mostraba el resumen de comanda; es el {@code payload} guardado. */
    record CommandSnapshot(long commandId, long accountId, int table, int sequence) {
    }

    /** Datos del evento {@code command.complete} (docs/06 §7.2): el resumen de una comanda completa. */
    public record CommandCompleteData(long notificationId, long commandId, long accountId, int table, int sequence) {
    }

    /**
     * Notificación con los datos que mostraba: {@code item} si es de un plato ({@code ITEM_READY}) o {@code command} si
     * es el resumen de una comanda ({@code COMMAND_COMPLETE}); siempre exactamente uno de los dos.
     */
    public record View(long id, String kind, String status, long eventSeq, ItemReadyData item,
            CommandCompleteData command, Instant createdAt) {
    }

    private final NotificationRepository notifications;
    private final CommandRepository commands;
    private final CommandItemRepository items;
    private final AccountRepository accounts;
    private final DiningTableRepository tables;
    private final AppUserRepository users;
    private final StreamHub hub;
    private final RealtimeEvents realtime;
    private final ItemOptionReader itemOptions;
    private final ObjectMapper json;
    private final Clock clock;

    public NotificationService(NotificationRepository notifications, CommandRepository commands,
            CommandItemRepository items, AccountRepository accounts, DiningTableRepository tables, AppUserRepository users, StreamHub hub, RealtimeEvents realtime, ItemOptionReader itemOptions,
            ObjectMapper json, Clock clock) {
        this.notifications = notifications;
        this.commands = commands;
        this.items = items;
        this.accounts = accounts;
        this.tables = tables;
        this.users = users;
        this.hub = hub;
        this.realtime = realtime;
        this.itemOptions = itemOptions;
        this.json = json;
        this.clock = clock;
    }

    @Override
    @Transactional
    public Created itemReady(CommandItem item, long accountId) {
        Account account = accounts.findById(accountId).orElseThrow();
        int table = tables.findById(account.getTableId()).orElseThrow().getNumber();
        AppUser waiter = users.findById(account.getWaiterId()).orElseThrow();
        Snapshot snapshot = new Snapshot(item.getId(), table, item.getProductName(), item.getQuantity(),
                item.getNote(), item.getCommandId(), accountId, item.getReadyAt(),
                itemOptions.byItems(List.of(item.getId())).getOrDefault(item.getId(), List.of()));
        Notification saved = notifications.saveAndFlush(Notification.itemReady(item.getId(), item.getCommandId(),
                account.getWaiterId(), json.writeValueAsString(snapshot), clock.instant()));
        StreamHub.Event event = new StreamHub.Event(saved.getEventSeq(), ITEM_READY_EVENT, readyData(saved, snapshot));
        AfterCommit.run(() -> hub.toUser(account.getWaiterId(), event));
        return new Created(saved.getId(), saved.getStatus().name(), saved.getEventSeq(), waiter.getFullName());
    }

    @Override
    @Transactional
    public void itemDelivered(long itemId) {
        notifications.markAttended(itemId, clock.instant());
    }

    /**
     * Resumen "comanda completa" (E6-6, RN-06). Con la comanda bloqueada cuenta los platos que no están cancelados: si
     * quedan al menos 2 y todos están {@code READY} o {@code DELIVERED}, crea una sola vez la notificación para el
     * responsable de la cuenta; y si todos están {@code DELIVERED}, la pasa a {@code ATTENDED}. El bloqueo evita que
     * dos platos que pasan a {@code READY} a la vez no vean cada uno el cambio del otro y el resumen se pierda.
     */
    @Override
    @Transactional
    public void commandProgress(long commandId, long accountId) {
        Command command = commands.lockById(commandId).orElseThrow();
        List<ItemStatus> active = items.activeStatuses(commandId);
        boolean allDone = active.size() >= 2
                && active.stream().allMatch(s -> s == ItemStatus.READY || s == ItemStatus.DELIVERED);
        boolean allDelivered = !active.isEmpty() && active.stream().allMatch(s -> s == ItemStatus.DELIVERED);
        if (allDone && !notifications.existsByKindAndCommandIdAndCommandItemIdIsNull(NotificationKind.COMMAND_COMPLETE,
                commandId)) {
            Account account = accounts.findById(accountId).orElseThrow();
            int table = tables.findById(account.getTableId()).orElseThrow().getNumber();
            CommandSnapshot snapshot = new CommandSnapshot(commandId, accountId, table, command.getSequence());
            Notification saved = notifications.saveAndFlush(Notification.commandComplete(commandId,
                    account.getWaiterId(), json.writeValueAsString(snapshot), clock.instant()));
            if (!allDelivered) {
                StreamHub.Event event = new StreamHub.Event(saved.getEventSeq(), COMMAND_COMPLETE_EVENT,
                        commandData(saved, snapshot));
                AfterCommit.run(() -> hub.toUser(account.getWaiterId(), event));
            }
        }
        if (allDelivered) {
            notifications.markCommandAttended(commandId, clock.instant());
        }
    }

    /** Pendientes del mesero en esos estados (por omisión los que aún requieren atención), sin platos cancelados. */
    @Transactional(readOnly = true)
    public List<View> pending(long userId, Collection<NotificationStatus> statuses) {
        Collection<NotificationStatus> wanted = statuses == null || statuses.isEmpty()
                ? Set.of(NotificationStatus.CREATED, NotificationStatus.RECEIVED) : statuses;
        return notifications.findPending(userId, wanted).stream().map(this::view).toList();
    }

    /**
     * El cliente confirma la recepción: {@code CREATED → RECEIVED}. Si ya estaba recibida o atendida no cambia y
     * responde igual (la confirmación es idempotente y nunca retrocede un estado). Una notificación ajena o
     * inexistente es {@code 404}.
     */
    @Transactional
    public View markReceived(long id, long userId) {
        int changed = notifications.markReceived(id, userId, clock.instant());
        Notification n = notifications.findById(id).filter(x -> x.getRecipientId() == userId)
                .orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
        if (changed == 1 && n.getKind() == NotificationKind.ITEM_READY) {
            announceReceived(n);
        }
        return view(n);
    }

    /**
     * {@code CREATED → RECEIVED} de la alerta de un plato: cocina lo ve en el mismo evento {@code kds.item.updated} (E6-5).
     * Solo si el plato sigue {@code READY}: el de un plato cancelado no cambia nada en el tablero. Un repetido no llega
     * aquí (la actualización no cambió ninguna fila), así que no se emite dos veces.
     */
    private void announceReceived(Notification n) {
        items.findById(n.getCommandItemId()).filter(i -> i.getStatus() == ItemStatus.READY).ifPresent(i -> {
            String waiter = users.findById(n.getRecipientId()).orElseThrow().getFullName();
            realtime.itemUpdated(i.getId(), ItemStatus.READY, new AlertState(NotificationStatus.RECEIVED.name(), waiter));
        });
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, AlertState> alertStates(Collection<Long> itemIds) {
        Map<Long, AlertState> states = new HashMap<>();
        if (itemIds.isEmpty()) {
            return states;
        }
        for (ItemAlertRow row : notifications.findItemAlerts(itemIds)) {
            states.put(row.itemId(), new AlertState(row.status().name(), row.recipient()));
        }
        return states;
    }

    /** Platos {@code READY} sin entregar de las cuentas del mesero: se calcula del estado, funciona sin SSE (E6-4). */
    @Transactional(readOnly = true)
    public List<ReadyItem> readyItems(long userId) {
        List<ReadyItemRow> rows = notifications.findReadyItems(userId);
        Map<Long, List<ItemOptionView>> options = itemOptions.byItems(rows.stream().map(ReadyItemRow::itemId).toList());
        return rows.stream().map(r -> new ReadyItem(r, options.getOrDefault(r.itemId(), List.of()))).toList();
    }

    /** Lo que el mesero no vio tras {@code Last-Event-ID}: solo notificaciones sin atender y de platos no cancelados. */
    @Transactional(readOnly = true)
    public List<StreamHub.Event> replayAfter(long userId, long lastEventId) {
        return notifications.findAfter(userId, lastEventId).stream().map(this::replayEvent).toList();
    }

    private StreamHub.Event replayEvent(Notification n) {
        View view = view(n);
        return view.item() != null ? new StreamHub.Event(n.getEventSeq(), ITEM_READY_EVENT, view.item())
                : new StreamHub.Event(n.getEventSeq(), COMMAND_COMPLETE_EVENT, view.command());
    }

    private View view(Notification n) {
        boolean ofCommand = n.getKind() == NotificationKind.COMMAND_COMPLETE;
        ItemReadyData item = ofCommand ? null : readyData(n, json.readValue(n.getPayload(), Snapshot.class));
        CommandCompleteData command = ofCommand
                ? commandData(n, json.readValue(n.getPayload(), CommandSnapshot.class)) : null;
        return new View(n.getId(), n.getKind().name(), n.getStatus().name(), n.getEventSeq(), item, command,
                n.getCreatedAt());
    }

    private static CommandCompleteData commandData(Notification n, CommandSnapshot s) {
        return new CommandCompleteData(n.getId(), s.commandId(), s.accountId(), s.table(), s.sequence());
    }

    private static ItemReadyData readyData(Notification n, Snapshot s) {
        return new ItemReadyData(n.getId(), s.itemId(), s.table(), s.product(), s.quantity(), s.note(),
                s.commandId(), s.accountId(), s.readyAt(), s.options() == null ? List.of() : s.options());
    }
}
