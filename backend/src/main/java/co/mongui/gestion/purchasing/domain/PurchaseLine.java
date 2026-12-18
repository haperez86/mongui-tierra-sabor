package co.mongui.gestion.purchasing.domain;

import java.math.BigDecimal;

import co.mongui.gestion.inventory.domain.InputUnit;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Línea de una compra: artículo de inventario, cantidad en la unidad o presentación comprada, costo unitario de
 * adquisición (no el precio de venta) y subtotal. {@code baseQuantity} queda nula en el borrador y se llena al
 * recibir, con lo que realmente entró al inventario.
 */
@Entity
@Table(name = "purchase_line")
public class PurchaseLine {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "purchase_id", nullable = false, updatable = false)
    private long purchaseId;

    @Column(name = "line_number", nullable = false, updatable = false)
    private int lineNumber;

    @Column(name = "inventory_item_id", nullable = false, updatable = false)
    private long inventoryItemId;

    @Column(name = "presentation_id", updatable = false)
    private Long presentationId;

    @Column(nullable = false, precision = 14, scale = 3, updatable = false)
    private BigDecimal quantity;

    @Enumerated(EnumType.STRING)
    @Column(name = "input_unit", length = 8, updatable = false)
    private InputUnit inputUnit;

    /** Etiqueta de lo comprado al guardar la línea: "kg", "bulto (50 kg)", la unidad del artículo... */
    @Column(name = "unit_label", nullable = false, length = 80, updatable = false)
    private String unitLabel;

    @Column(name = "base_quantity", precision = 14, scale = 3)
    private BigDecimal baseQuantity;

    @Column(name = "unit_cost", nullable = false, updatable = false)
    private long unitCost;

    @Column(nullable = false, updatable = false)
    private long subtotal;

    protected PurchaseLine() {
    }

    public PurchaseLine(long purchaseId, int lineNumber, long inventoryItemId, Long presentationId,
            BigDecimal quantity, InputUnit inputUnit, String unitLabel, long unitCost, long subtotal) {
        this.purchaseId = purchaseId;
        this.lineNumber = lineNumber;
        this.inventoryItemId = inventoryItemId;
        this.presentationId = presentationId;
        this.quantity = quantity;
        this.inputUnit = inputUnit;
        this.unitLabel = unitLabel;
        this.unitCost = unitCost;
        this.subtotal = subtotal;
    }

    public void received(BigDecimal baseQuantity) {
        this.baseQuantity = baseQuantity;
    }

    public Long getId() {
        return id;
    }

    public long getPurchaseId() {
        return purchaseId;
    }

    public int getLineNumber() {
        return lineNumber;
    }

    public long getInventoryItemId() {
        return inventoryItemId;
    }

    public Long getPresentationId() {
        return presentationId;
    }

    public BigDecimal getQuantity() {
        return quantity;
    }

    public InputUnit getInputUnit() {
        return inputUnit;
    }

    public String getUnitLabel() {
        return unitLabel;
    }

    public BigDecimal getBaseQuantity() {
        return baseQuantity;
    }

    public long getUnitCost() {
        return unitCost;
    }

    public long getSubtotal() {
        return subtotal;
    }
}
