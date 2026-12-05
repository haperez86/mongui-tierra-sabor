package co.mongui.gestion.notifications.domain;

import java.time.Instant;

import org.hibernate.annotations.Generated;
import org.hibernate.generator.EventType;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Notificación al mesero responsable. {@code eventSeq} lo asigna la base de datos al insertar (columna de identidad):
 * crece sin retroceder y es el id del evento SSE ({@code Last-Event-ID}). {@code payload} es la copia en JSON de lo
 * que mostraba la alerta (mesa, plato, observación), para que no cambie si el menú cambia después.
 */
@Entity
@Table(name = "notification")
public class Notification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false)
    private NotificationKind kind;

    @Column(name = "command_item_id", updatable = false)
    private Long commandItemId;

    @Column(name = "command_id", nullable = false, updatable = false)
    private Long commandId;

    @Column(name = "recipient_id", nullable = false, updatable = false)
    private Long recipientId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private NotificationStatus status;

    @Generated(event = EventType.INSERT)
    @Column(name = "event_seq", insertable = false, updatable = false)
    private Long eventSeq;

    @Column(nullable = false, updatable = false)
    private String payload;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "received_at")
    private Instant receivedAt;

    @Column(name = "attended_at")
    private Instant attendedAt;

    protected Notification() {
    }

    /** Alerta de un plato listo, en estado {@code CREATED}. */
    public static Notification itemReady(Long commandItemId, Long commandId, Long recipientId, String payload,
            Instant now) {
        Notification n = new Notification();
        n.kind = NotificationKind.ITEM_READY;
        n.commandItemId = commandItemId;
        n.commandId = commandId;
        n.recipientId = recipientId;
        n.status = NotificationStatus.CREATED;
        n.payload = payload;
        n.createdAt = now;
        return n;
    }

    /** Resumen de una comanda completa (E6-6), en estado {@code CREATED}; no está ligado a un plato. */
    public static Notification commandComplete(Long commandId, Long recipientId, String payload, Instant now) {
        Notification n = new Notification();
        n.kind = NotificationKind.COMMAND_COMPLETE;
        n.commandId = commandId;
        n.recipientId = recipientId;
        n.status = NotificationStatus.CREATED;
        n.payload = payload;
        n.createdAt = now;
        return n;
    }

    public Long getId() {
        return id;
    }

    public NotificationKind getKind() {
        return kind;
    }

    public Long getCommandItemId() {
        return commandItemId;
    }

    public Long getCommandId() {
        return commandId;
    }

    public Long getRecipientId() {
        return recipientId;
    }

    public NotificationStatus getStatus() {
        return status;
    }

    public Long getEventSeq() {
        return eventSeq;
    }

    public String getPayload() {
        return payload;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getReceivedAt() {
        return receivedAt;
    }

    public Instant getAttendedAt() {
        return attendedAt;
    }
}
