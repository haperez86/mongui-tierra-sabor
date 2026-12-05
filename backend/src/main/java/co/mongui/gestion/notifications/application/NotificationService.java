package co.mongui.gestion.notifications.application;

import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.ItemAlerts;
import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.notifications.domain.Notification;
import co.mongui.gestion.notifications.domain.NotificationStatus;
import co.mongui.gestion.notifications.infrastructure.NotificationRepository;
import co.mongui.gestion.notifications.infrastructure.ReadyItemRow;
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

    /** Copia de lo que mostraba la alerta; es el {@code payload} guardado. */
    record Snapshot(long itemId, int table, String product, int quantity, String note, long commandId, long accountId,
            Instant readyAt) {
    }

    /** Datos del evento {@code item.ready}: la copia más el id de la notificación (docs/06 §7.1). */
    public record ItemReadyData(long notificationId, long itemId, int table, String product, int quantity,
            String note, long commandId, long accountId, Instant readyAt) {
    }

    /** Notificación con los datos que mostraba. */
    public record View(long id, String kind, String status, long eventSeq, ItemReadyData data, Instant createdAt) {
    }

    private final NotificationRepository notifications;
    private final AccountRepository accounts;
    private final DiningTableRepository tables;
    private final AppUserRepository users;
    private final StreamHub hub;
    private final ObjectMapper json;
    private final Clock clock;

    public NotificationService(NotificationRepository notifications, AccountRepository accounts,
            DiningTableRepository tables, AppUserRepository users, StreamHub hub, ObjectMapper json, Clock clock) {
        this.notifications = notifications;
        this.accounts = accounts;
        this.tables = tables;
        this.users = users;
        this.hub = hub;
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
                item.getNote(), item.getCommandId(), accountId, item.getReadyAt());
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
        notifications.markReceived(id, userId, clock.instant());
        Notification n = notifications.findById(id).filter(x -> x.getRecipientId() == userId)
                .orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
        return view(n);
    }

    /** Platos {@code READY} sin entregar de las cuentas del mesero: se calcula del estado, funciona sin SSE (E6-4). */
    @Transactional(readOnly = true)
    public List<ReadyItemRow> readyItems(long userId) {
        return notifications.findReadyItems(userId);
    }

    /** Lo que el mesero no vio tras {@code Last-Event-ID}: solo notificaciones sin atender y de platos no cancelados. */
    @Transactional(readOnly = true)
    public List<StreamHub.Event> replayAfter(long userId, long lastEventId) {
        return notifications.findAfter(userId, lastEventId).stream()
                .map(n -> new StreamHub.Event(n.getEventSeq(), ITEM_READY_EVENT, view(n).data())).toList();
    }

    private View view(Notification n) {
        return new View(n.getId(), n.getKind().name(), n.getStatus().name(), n.getEventSeq(),
                readyData(n, json.readValue(n.getPayload(), Snapshot.class)), n.getCreatedAt());
    }

    private static ItemReadyData readyData(Notification n, Snapshot s) {
        return new ItemReadyData(n.getId(), s.itemId(), s.table(), s.product(), s.quantity(), s.note(),
                s.commandId(), s.accountId(), s.readyAt());
    }
}
