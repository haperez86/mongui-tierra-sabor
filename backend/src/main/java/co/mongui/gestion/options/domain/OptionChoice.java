package co.mongui.gestion.options.domain;

import java.math.BigDecimal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One option of a group. {@code available = false} is the manual "Agotado" flag; the effective sold-out state also
 * depends on the linked inventory article (computed, never stored).
 */
@Entity
@Table(name = "option_choice")
public class OptionChoice {

    public static final int MAX_NAME = 60;
    public static final long MAX_EXTRA_PRICE = 100_000_000L;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "group_id", nullable = false, updatable = false)
    private Long groupId;

    @Column(nullable = false, length = MAX_NAME)
    private String name;

    @Column(name = "extra_price", nullable = false)
    private long extraPrice;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(nullable = false)
    private boolean available = true;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "inventory_item_id")
    private Long inventoryItemId;

    @Column(name = "units_per_sale", nullable = false, precision = 14, scale = 3)
    private BigDecimal unitsPerSale = BigDecimal.ONE.setScale(3);

    protected OptionChoice() {
    }

    public OptionChoice(Long groupId, String name, long extraPrice, int sortOrder, Long inventoryItemId,
            BigDecimal unitsPerSale) {
        this.groupId = groupId;
        this.sortOrder = sortOrder;
        edit(name, extraPrice, inventoryItemId, unitsPerSale);
    }

    public void edit(String name, long extraPrice, Long inventoryItemId, BigDecimal unitsPerSale) {
        this.name = name;
        this.extraPrice = extraPrice;
        this.inventoryItemId = inventoryItemId;
        this.unitsPerSale = unitsPerSale.setScale(3);
    }

    public Long getId() {
        return id;
    }

    public Long getGroupId() {
        return groupId;
    }

    public String getName() {
        return name;
    }

    public long getExtraPrice() {
        return extraPrice;
    }

    public int getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }

    public boolean isAvailable() {
        return available;
    }

    public void setAvailable(boolean available) {
        this.available = available;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public Long getInventoryItemId() {
        return inventoryItemId;
    }

    public BigDecimal getUnitsPerSale() {
        return unitsPerSale;
    }
}
