package co.mongui.gestion.options.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Reusable group of options (flavour, brand, type...). A single-choice group ({@code multiple = false}) always has
 * min/max 1/1; {@code required} decides whether the waiter must pick. Never deleted: it is deactivated.
 */
@Entity
@Table(name = "option_group")
public class OptionGroup {

    public static final int MAX_NAME = 60;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = MAX_NAME)
    private String name;

    @Column(nullable = false)
    private boolean required;

    @Column(nullable = false)
    private boolean multiple;

    @Column(name = "min_select", nullable = false)
    private int minSelect;

    @Column(name = "max_select", nullable = false)
    private int maxSelect;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected OptionGroup() {
    }

    public OptionGroup(String name, boolean required, boolean multiple, int minSelect, int maxSelect, int sortOrder,
            Instant createdAt) {
        edit(name, required, multiple, minSelect, maxSelect);
        this.sortOrder = sortOrder;
        this.createdAt = createdAt;
    }

    /** The caller already validated and normalized the range (see the group service). */
    public void edit(String name, boolean required, boolean multiple, int minSelect, int maxSelect) {
        this.name = name;
        this.required = required;
        this.multiple = multiple;
        this.minSelect = minSelect;
        this.maxSelect = maxSelect;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public boolean isRequired() {
        return required;
    }

    public boolean isMultiple() {
        return multiple;
    }

    public int getMinSelect() {
        return minSelect;
    }

    public int getMaxSelect() {
        return maxSelect;
    }

    public int getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }
}
