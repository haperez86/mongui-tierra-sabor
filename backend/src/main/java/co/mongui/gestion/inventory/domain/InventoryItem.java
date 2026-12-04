package co.mongui.gestion.inventory.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

/**
 * Artículo del catálogo maestro de inventario (bebida, ingrediente, insumo u otro). La cantidad solo cambia por
 * {@link #apply(long)}, siempre con la fila bloqueada ({@code FOR UPDATE}) y dentro de la transacción que registra el
 * movimiento. La columna {@code product_id} de V6 está deprecada y no se mapea.
 */
@Entity
@Table(name = "inventory_item")
public class InventoryItem {

    /** Tope de existencias por artículo (coincide con el CHECK de la tabla). */
    public static final long MAX_ON_HAND = 1_000_000_000L;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 60)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "item_type", nullable = false, length = 12)
    private ItemType itemType;

    @Enumerated(EnumType.STRING)
    @Column(name = "unit_type", nullable = false, length = 10)
    private UnitType unitType;

    @Column(nullable = false, length = 20)
    private String unit;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "quantity_on_hand", nullable = false)
    private long quantityOnHand;

    @Version
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected InventoryItem() {
    }

    public InventoryItem(String name, ItemType itemType, UnitType unitType, String unit, Instant createdAt) {
        this.name = name;
        this.itemType = itemType;
        this.unitType = unitType;
        this.unit = unit;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public ItemType getItemType() {
        return itemType;
    }

    public UnitType getUnitType() {
        return unitType;
    }

    public String getUnit() {
        return unit;
    }

    public boolean isActive() {
        return active;
    }

    public long getQuantityOnHand() {
        return quantityOnHand;
    }

    public void edit(String name, ItemType itemType, UnitType unitType, String unit) {
        this.name = name;
        this.itemType = itemType;
        this.unitType = unitType;
        this.unit = unit;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    /** Aplica un cambio con signo y devuelve la existencia resultante. El servicio ya validó que no queda negativa. */
    public long apply(long change) {
        long after = quantityOnHand + change;
        if (after < 0 || after > MAX_ON_HAND) {
            throw new IllegalStateException("Existencia fuera de rango: " + after);
        }
        quantityOnHand = after;
        return after;
    }
}
