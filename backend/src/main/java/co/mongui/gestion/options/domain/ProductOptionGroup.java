package co.mongui.gestion.options.domain;

import java.io.Serializable;
import java.util.Objects;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

/** A group assigned to a product, in display order. */
@Entity
@IdClass(ProductOptionGroup.Key.class)
@Table(name = "product_option_group")
public class ProductOptionGroup {

    /** Composite key. */
    public static class Key implements Serializable {
        private Long productId;
        private Long groupId;

        public Key() {
        }

        public Key(Long productId, Long groupId) {
            this.productId = productId;
            this.groupId = groupId;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && Objects.equals(productId, k.productId) && Objects.equals(groupId, k.groupId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(productId, groupId);
        }
    }

    @Id
    @Column(name = "product_id", nullable = false, updatable = false)
    private Long productId;

    @Id
    @Column(name = "group_id", nullable = false, updatable = false)
    private Long groupId;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    protected ProductOptionGroup() {
    }

    public ProductOptionGroup(Long productId, Long groupId, int sortOrder) {
        this.productId = productId;
        this.groupId = groupId;
        this.sortOrder = sortOrder;
    }

    public Long getProductId() {
        return productId;
    }

    public Long getGroupId() {
        return groupId;
    }

    public int getSortOrder() {
        return sortOrder;
    }
}
