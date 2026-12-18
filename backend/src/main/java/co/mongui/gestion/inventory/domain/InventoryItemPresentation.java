package co.mongui.gestion.inventory.domain;

import java.math.BigDecimal;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Presentación habitual de compra de un artículo ("bulto de papa" = 50 kg). Guarda su cantidad en la unidad base.
 * Cambiarla o desactivarla no altera movimientos pasados: cada movimiento guarda su propia instantánea.
 */
@Entity
@Table(name = "inventory_item_presentation")
public class InventoryItemPresentation {

    /** Coincide con el CHECK de la tabla y con el tope de un movimiento. */
    public static final long MAX_BASE_QUANTITY = 1_000_000L;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "inventory_item_id", nullable = false, updatable = false)
    private Long itemId;

    @Column(nullable = false, length = 40)
    private String name;

    @Column(name = "base_quantity", nullable = false, precision = 14, scale = 3)
    private BigDecimal baseQuantity;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected InventoryItemPresentation() {
    }

    public InventoryItemPresentation(Long itemId, String name, BigDecimal baseQuantity, Instant createdAt) {
        this.itemId = itemId;
        this.name = name;
        this.baseQuantity = baseQuantity;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public Long getItemId() {
        return itemId;
    }

    public String getName() {
        return name;
    }

    public BigDecimal getBaseQuantity() {
        return baseQuantity;
    }

    public boolean isActive() {
        return active;
    }

    public void edit(String name, BigDecimal baseQuantity) {
        this.name = name;
        this.baseQuantity = baseQuantity;
    }

    public void setActive(boolean active) {
        this.active = active;
    }
}
