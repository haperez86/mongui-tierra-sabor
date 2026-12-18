package co.mongui.gestion.inventory.domain;

import java.math.BigDecimal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Línea de la receta de un producto: cantidad, en la unidad base del artículo, que se descuenta por porción. La
 * receta es el conjunto de líneas del producto. {@code product_mode} es siempre {@code RECIPE}: el FK compuesto de la
 * base impide líneas en un producto con otro modo.
 */
@Entity
@Table(name = "recipe_line")
public class RecipeLine {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "product_id", nullable = false, updatable = false)
    private Long productId;

    @Column(name = "product_mode", nullable = false, insertable = false, updatable = false)
    private String productMode;

    @Column(name = "inventory_item_id", nullable = false, updatable = false)
    private Long inventoryItemId;

    @Column(nullable = false, updatable = false, precision = 14, scale = 3)
    private BigDecimal quantity;

    @Column(nullable = false, updatable = false)
    private int position;

    protected RecipeLine() {
    }

    public RecipeLine(Long productId, Long inventoryItemId, BigDecimal quantity, int position) {
        this.productId = productId;
        this.inventoryItemId = inventoryItemId;
        this.quantity = quantity;
        this.position = position;
    }

    public Long getId() {
        return id;
    }

    public Long getProductId() {
        return productId;
    }

    public Long getInventoryItemId() {
        return inventoryItemId;
    }

    public BigDecimal getQuantity() {
        return quantity;
    }

    public int getPosition() {
        return position;
    }
}
