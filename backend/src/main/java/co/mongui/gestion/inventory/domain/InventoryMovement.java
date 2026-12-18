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
    @Column(nullable = false, length = 16, updatable = false)
    private MovementType type;

    /** Con signo: entrada +, salida -, ajuste = conteo - existencia anterior. */
    @Column(name = "quantity_change", nullable = false, updatable = false, precision = 14, scale = 3)
    private BigDecimal quantityChange;

    @Column(name = "quantity_after", nullable = false, updatable = false, precision = 14, scale = 3)
    private BigDecimal quantityAfter;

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

    /** Trazabilidad de una entrada por compra recibida; todo nulo en los demás movimientos. */
    @Column(name = "purchase_id", updatable = false)
    private Long purchaseId;

    @Column(name = "purchase_line_id", updatable = false)
    private Long purchaseLineId;

    @Column(name = "supplier_id", updatable = false)
    private Long supplierId;

    /** Costo de adquisición por la unidad o presentación comprada (pesos). No es el precio de venta. */
    @Column(name = "unit_cost", updatable = false)
    private Long unitCost;

    @Column(name = "line_cost", updatable = false)
    private Long lineCost;

    @Column(name = "user_id", nullable = false, updatable = false)
    private long userId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected InventoryMovement() {
    }

    public InventoryMovement(InventoryItem item, MovementType type, BigDecimal quantityChange,
            BigDecimal quantityAfter, ReasonCode reasonCode, String reason, BigDecimal inputQuantity, String inputLabel, long userId,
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
    public static InventoryMovement forCommandItem(InventoryItem item, MovementType type,
            BigDecimal quantityChange, BigDecimal quantityAfter, String reason, long commandItemId, long userId, Instant createdAt) {
        InventoryMovement movement = new InventoryMovement(item, type, quantityChange, quantityAfter, ReasonCode.OTHER,
                reason, null, null, userId, createdAt);
        movement.commandItemId = commandItemId;
        return movement;
    }

    /** Entrada por la recepción de una compra: motivo PURCHASE y con su compra, línea, proveedor y costo. */
    public static InventoryMovement forPurchase(InventoryItem item, BigDecimal quantityChange, BigDecimal quantityAfter,
            String reason, BigDecimal inputQuantity, String inputLabel, long purchaseId, long purchaseLineId,
            long supplierId, long unitCost, long lineCost, long userId, Instant createdAt) {
        InventoryMovement movement = new InventoryMovement(item, MovementType.ENTRY, quantityChange, quantityAfter,
                ReasonCode.PURCHASE, reason, inputQuantity, inputLabel, userId, createdAt);
        movement.purchaseId = purchaseId;
        movement.purchaseLineId = purchaseLineId;
        movement.supplierId = supplierId;
        movement.unitCost = unitCost;
        movement.lineCost = lineCost;
        return movement;
    }

    public Long getPurchaseId() {
        return purchaseId;
    }

    public Long getSupplierId() {
        return supplierId;
    }

    public Long getUnitCost() {
        return unitCost;
    }

    public Long getLineCost() {
        return lineCost;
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

    public BigDecimal getQuantityChange() {
        return quantityChange;
    }

    public BigDecimal getQuantityAfter() {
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
