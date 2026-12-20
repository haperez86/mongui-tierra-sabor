package co.mongui.gestion.cash.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Ingreso o egreso manual de efectivo del turno, con concepto. Inmutable. */
@Entity
@Table(name = "cash_movement")
public class CashMovement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "cash_session_id", nullable = false, updatable = false)
    private Long cashSessionId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false)
    private CashMovementType type;

    @Column(nullable = false, updatable = false)
    private long amount;

    @Column(nullable = false, updatable = false)
    private String reason;

    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** Marca de anulación (corrección del administrador): un movimiento anulado no suma a entradas ni salidas. */
    @Column(name = "voided_at")
    private Instant voidedAt;

    protected CashMovement() {
    }

    public CashMovement(Long cashSessionId, CashMovementType type, long amount, String reason, Long userId,
            Instant createdAt) {
        this.cashSessionId = cashSessionId;
        this.type = type;
        this.amount = amount;
        this.reason = reason;
        this.userId = userId;
        this.createdAt = createdAt;
    }

    public Instant getVoidedAt() {
        return voidedAt;
    }

    public Long getId() {
        return id;
    }

    public Long getCashSessionId() {
        return cashSessionId;
    }

    public CashMovementType getType() {
        return type;
    }

    public long getAmount() {
        return amount;
    }

    public String getReason() {
        return reason;
    }

    public Long getUserId() {
        return userId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
