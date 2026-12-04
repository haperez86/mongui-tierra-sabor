package co.mongui.gestion.menu.domain;

import java.time.Instant;

import org.hibernate.annotations.DynamicUpdate;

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

/**
 * Producto de la carta. Nunca se borra: se retira con {@code active = false}. Precio entero en COP.
 *
 * <p>{@code @DynamicUpdate}: el UPDATE incluye solo las columnas que cambiaron. Así, editar o retirar un producto
 * con una copia ya obsoleta no pisa la vinculación con el inventario, que cambia en otra transacción.
 *
 * <p>La vinculación con un artículo de inventario es opcional ({@code inventoryItemId} nulo = no controlado). Se guarda
 * como identificador y no como asociación para que el menú no dependa del paquete de inventario. La columna
 * {@code track_stock} de V6 está deprecada: ya no se lee ni se escribe.
 */
@Entity
@DynamicUpdate
@Table(name = "product")
public class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 60)
    private String name;

    @Column(length = 120)
    private String description;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false)
    private Category category;

    @Column(nullable = false)
    private long price;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ProductKind kind;

    @Column(nullable = false)
    private boolean active = true;

    /** Artículo de inventario que se descuenta al vender este producto; nulo si el producto no está controlado. */
    @Column(name = "inventory_item_id")
    private Long inventoryItemId;

    /** Unidades base del artículo que se descuentan por venta (se ignora sin vinculación). */
    @Column(name = "units_per_sale", nullable = false)
    private int unitsPerSale = 1;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected Product() {
    }

    public Product(String name, String description, Category category, long price, ProductKind kind,
            Instant createdAt) {
        this.name = name;
        this.description = description;
        this.category = category;
        this.price = price;
        this.kind = kind;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public String getDescription() {
        return description;
    }

    public Category getCategory() {
        return category;
    }

    public long getPrice() {
        return price;
    }

    public ProductKind getKind() {
        return kind;
    }

    public boolean isActive() {
        return active;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void edit(String name, String description, Category category, long price, ProductKind kind) {
        this.name = name;
        this.description = description;
        this.category = category;
        this.price = price;
        this.kind = kind;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public Long getInventoryItemId() {
        return inventoryItemId;
    }

    public int getUnitsPerSale() {
        return unitsPerSale;
    }

    /** Vincula el producto con un artículo de inventario. Lo llama el inventario, con la fila del producto bloqueada. */
    public void linkInventory(long inventoryItemId, int unitsPerSale) {
        this.inventoryItemId = inventoryItemId;
        this.unitsPerSale = unitsPerSale;
    }

    /** Deja el producto como no controlado. */
    public void unlinkInventory() {
        this.inventoryItemId = null;
        this.unitsPerSale = 1;
    }
}
