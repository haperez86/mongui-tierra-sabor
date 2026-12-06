package co.mongui.gestion.inventory.domain;

import java.math.BigDecimal;
import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** Movimiento de inventario. Inmutable: no hay setters y la base rechaza UPDATE y DELETE. */
@Entity
@Table(name = "inventory_movement")
public class InventoryMovement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "inventory_item_id", nullable = false, updatable = false)
    private InventoryItem item;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12, updatable = false)
    private MovementType type;

    /** Con signo: entrada +, salida -, ajuste = conteo - existencia anterior. */
    @Column(name = "quantity_change", nullable = false, updatable = false)
    private long quantityChange;

    @Column(name = "quantity_after", nullable = false, updatable = false)
    private long quantityAfter;

    @Column(length = 120, updatable = false)
    private String reason;

    /** Motivo del catálogo (compra, desperdicio, otro); los movimientos de la Fase 3 quedaron en OTHER. */
    @Enumerated(EnumType.STRING)
    @Column(name = "reason_code", nullable = false, length = 10, updatable = false)
    private ReasonCode reasonCode;

    /** Lo que el usuario tecleó (por ejemplo 2 bultos o 4,2 kg), como instantánea; nulo si tecleó la unidad base. */
    @Column(name = "input_quantity", precision = 14, scale = 3, updatable = false)
    private BigDecimal inputQuantity;

    @Column(name = "input_label", length = 80, updatable = false)
    private String inputLabel;

    /** Plato de comanda que originó una venta o su reposición (4B); nulo en los movimientos manuales. */
    @Column(name = "command_item_id", updatable = false)
    private Long commandItemId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private long userId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected InventoryMovement() {
    }

    public InventoryMovement(InventoryItem item, MovementType type, long quantityChange, long quantityAfter,
            ReasonCode reasonCode, String reason, BigDecimal inputQuantity, String inputLabel, long userId,
            Instant createdAt) {
        this.item = item;
        this.type = type;
        this.quantityChange = quantityChange;
        this.quantityAfter = quantityAfter;
        this.reasonCode = reasonCode;
        this.reason = reason;
        this.inputQuantity = inputQuantity;
        this.inputLabel = inputLabel;
        this.userId = userId;
        this.createdAt = createdAt;
    }

    /** Movimiento automático ligado a un plato (SALE o SALE_REVERSAL). */
    public static InventoryMovement forCommandItem(InventoryItem item, MovementType type, long quantityChange,
            long quantityAfter, String reason, long commandItemId, long userId, Instant createdAt) {
        InventoryMovement movement = new InventoryMovement(item, type, quantityChange, quantityAfter, ReasonCode.OTHER,
                reason, null, null, userId, createdAt);
        movement.commandItemId = commandItemId;
        return movement;
    }

    public Long getId() {
        return id;
    }

    public InventoryItem getItem() {
        return item;
    }

    public MovementType getType() {
        return type;
    }

    public long getQuantityChange() {
        return quantityChange;
    }

    public long getQuantityAfter() {
        return quantityAfter;
    }

    public String getReason() {
        return reason;
    }

    public ReasonCode getReasonCode() {
        return reasonCode;
    }

    public BigDecimal getInputQuantity() {
        return inputQuantity;
    }

    public String getInputLabel() {
        return inputLabel;
    }

    public Long getCommandItemId() {
        return commandItemId;
    }

    public long getUserId() {
        return userId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
