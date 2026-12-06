package co.mongui.gestion.accounts.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Comanda: envío de platos de una cuenta. Inmutable tras el envío. {@code sequence} va de 1 a n por cuenta. */
@Entity
@Table(name = "command")
public class Command {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "account_id", nullable = false, updatable = false)
    private Long accountId;

    @Column(nullable = false, updatable = false)
    private int sequence;

    @Column(name = "sent_at", nullable = false, updatable = false)
    private Instant sentAt;

    @Column(name = "sent_by", nullable = false, updatable = false)
    private Long sentBy;

    @Column(name = "idempotency_key", nullable = false, updatable = false)
    private String idempotencyKey;

    protected Command() {
    }

    public Command(Long accountId, int sequence, Instant sentAt, Long sentBy, String idempotencyKey) {
        this.accountId = accountId;
        this.sequence = sequence;
        this.sentAt = sentAt;
        this.sentBy = sentBy;
        this.idempotencyKey = idempotencyKey;
    }

    public Long getId() {
        return id;
    }

    public Long getAccountId() {
        return accountId;
    }

    public int getSequence() {
        return sequence;
    }

    public Instant getSentAt() {
        return sentAt;
    }

    public Long getSentBy() {
        return sentBy;
    }

    public String getIdempotencyKey() {
        return idempotencyKey;
    }
}
