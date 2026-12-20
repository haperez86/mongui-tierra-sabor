package co.mongui.gestion.notifications.infrastructure;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.notifications.domain.Notification;
import co.mongui.gestion.notifications.domain.NotificationStatus;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

    /**
     * Pendientes de un mesero en esos estados, en orden de aparición. Los de un plato cancelado no cuentan: se
     * descartan sin pasar a {@code ATTENDED} (docs/06 §7.3, regla 5).
     */
    @Query("""
            select n from Notification n
            left join co.mongui.gestion.accounts.domain.CommandItem i on i.id = n.commandItemId
            where n.recipientId = :recipientId and n.status in :statuses
              and (n.commandItemId is null or i.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED)
            order by n.eventSeq
            """)
    List<Notification> findPending(@Param("recipientId") Long recipientId,
            @Param("statuses") Collection<NotificationStatus> statuses);

    /** Lo que un cliente que reconecta con {@code Last-Event-ID} aún no vio: posterior a ese número y sin atender. */
    @Query("""
            select n from Notification n
            left join co.mongui.gestion.accounts.domain.CommandItem i on i.id = n.commandItemId
            where n.recipientId = :recipientId and n.eventSeq > :afterSeq
              and n.status in (co.mongui.gestion.notifications.domain.NotificationStatus.CREATED,
                               co.mongui.gestion.notifications.domain.NotificationStatus.RECEIVED)
              and (n.commandItemId is null or i.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED)
            order by n.eventSeq
            """)
    List<Notification> findAfter(@Param("recipientId") Long recipientId, @Param("afterSeq") long afterSeq);

    /** {@code CREATED → RECEIVED} condicional: devuelve 1 solo si la notificación seguía en {@code CREATED}. */
    @Modifying(flushAutomatically = true)
    @Query("""
            update Notification n set n.status = co.mongui.gestion.notifications.domain.NotificationStatus.RECEIVED,
                n.receivedAt = :now
            where n.id = :id and n.recipientId = :recipientId
              and n.status = co.mongui.gestion.notifications.domain.NotificationStatus.CREATED
            """)
    int markReceived(@Param("id") Long id, @Param("recipientId") Long recipientId, @Param("now") Instant now);

    /** El plato se entregó: su notificación, en cualquier estado anterior, pasa a {@code ATTENDED}. */
    @Modifying(flushAutomatically = true)
    @Query("""
            update Notification n set n.status = co.mongui.gestion.notifications.domain.NotificationStatus.ATTENDED,
                n.attendedAt = :now
            where n.commandItemId = :itemId
              and n.status <> co.mongui.gestion.notifications.domain.NotificationStatus.ATTENDED
            """)
    int markAttended(@Param("itemId") Long itemId, @Param("now") Instant now);

    /** ¿La comanda ya tiene su resumen? (a lo sumo uno: {@code UNIQUE(kind, command_id)}). */
    boolean existsByKindAndCommandIdAndCommandItemIdIsNull(co.mongui.gestion.notifications.domain.NotificationKind kind,
            Long commandId);

    /** Todos los platos activos de la comanda se entregaron: su resumen pasa a {@code ATTENDED}. */
    @Modifying(flushAutomatically = true)
    @Query("""
            update Notification n set n.status = co.mongui.gestion.notifications.domain.NotificationStatus.ATTENDED,
                n.attendedAt = :now
            where n.commandId = :commandId and n.commandItemId is null
              and n.kind = co.mongui.gestion.notifications.domain.NotificationKind.COMMAND_COMPLETE
              and n.status <> co.mongui.gestion.notifications.domain.NotificationStatus.ATTENDED
            """)
    int markCommandAttended(@Param("commandId") Long commandId, @Param("now") Instant now);

    /** Alertas vigentes (sin atender) de los platos dados, con el nombre del mesero que las recibe: tablero de cocina. */
    @Query("""
            select new co.mongui.gestion.notifications.infrastructure.ItemAlertRow(n.commandItemId, n.status, u.fullName)
            from Notification n
            join co.mongui.gestion.users.domain.AppUser u on u.id = n.recipientId
            where n.kind = co.mongui.gestion.notifications.domain.NotificationKind.ITEM_READY
              and n.commandItemId in :itemIds
              and n.status <> co.mongui.gestion.notifications.domain.NotificationStatus.ATTENDED
            """)
    List<ItemAlertRow> findItemAlerts(@Param("itemIds") Collection<Long> itemIds);

    /** Platos {@code READY} de las cuentas vivas del mesero: la fuente de la pestaña "Listos". */
    @Query("""
            select new co.mongui.gestion.notifications.infrastructure.ReadyItemRow(i.id, i.commandId, i.accountId,
                t.number, i.productName, i.quantity, i.note, i.readyAt, n.id, n.status)
            from co.mongui.gestion.accounts.domain.CommandItem i
            join co.mongui.gestion.accounts.domain.Account a on a.id = i.accountId
            join co.mongui.gestion.tables.domain.DiningTable t on t.id = a.tableId
            left join Notification n on n.commandItemId = i.id
            where a.waiterId = :waiterId
              and a.status not in (co.mongui.gestion.accounts.domain.AccountStatus.CLOSED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.CANCELLED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.VOIDED)
              and i.status = co.mongui.gestion.accounts.domain.ItemStatus.READY
            order by i.readyAt, i.id
            """)
    List<ReadyItemRow> findReadyItems(@Param("waiterId") Long waiterId);
}
