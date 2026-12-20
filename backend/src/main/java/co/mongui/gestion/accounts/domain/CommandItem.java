package co.mongui.gestion.accounts.domain;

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
 * Plato de una comanda. Nombre y precio quedan congelados al enviar (RN-08). Una línea con cantidad comparte estado
 * (DP-09). Los platos que no pasan por cocina nacen {@code READY} (DP-02).
 */
@Entity
@Table(name = "command_item")
public class CommandItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "command_id", nullable = false, updatable = false)
    private Long commandId;

    @Column(name = "account_id", nullable = false, updatable = false)
    private Long accountId;

    @Column(name = "product_id", nullable = false, updatable = false)
    private Long productId;

    @Column(name = "product_name", nullable = false, updatable = false)
    private String productName;

    @Column(name = "unit_price", nullable = false, updatable = false)
    private long unitPrice;

    @Column(nullable = false, updatable = false)
    private int quantity;

    @Column(updatable = false)
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private ItemStatus status;

    @Column(name = "routes_to_kitchen", nullable = false, updatable = false)
    private boolean routesToKitchen;

    @Column(name = "ready_at")
    private Instant readyAt;

    @Column(name = "delivered_at")
    private Instant deliveredAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancelled_by")
    private Long cancelledBy;

    @Version
    @Column(nullable = false)
    private long version;

    protected CommandItem() {
    }

    /**
     * Plato nuevo con nombre y precio congelados (RN-08). Un plato de cocina nace {@code PENDING}; uno que no pasa por
     * cocina nace {@code READY} (DP-02) y su {@code readyAt} es el momento del envío.
     */
    public CommandItem(Long commandId, Long accountId, Long productId, String productName, long unitPrice,
            int quantity, String note, boolean routesToKitchen, Instant now) {
        this.commandId = commandId;
        this.accountId = accountId;
        this.productId = productId;
        this.productName = productName;
        this.unitPrice = unitPrice;
        this.quantity = quantity;
        this.note = note;
        this.routesToKitchen = routesToKitchen;
        this.status = routesToKitchen ? ItemStatus.PENDING : ItemStatus.READY;
        this.readyAt = routesToKitchen ? null : now;
    }

    public Long getId() {
        return id;
    }

    public Long getCommandId() {
        return commandId;
    }

    public Long getAccountId() {
        return accountId;
    }

    public Long getProductId() {
        return productId;
    }

    public String getProductName() {
        return productName;
    }

    public long getUnitPrice() {
        return unitPrice;
    }

    public int getQuantity() {
        return quantity;
    }

    public String getNote() {
        return note;
    }

    public ItemStatus getStatus() {
        return status;
    }

    public boolean isRoutesToKitchen() {
        return routesToKitchen;
    }

    public Instant getReadyAt() {
        return readyAt;
    }

    public Instant getDeliveredAt() {
        return deliveredAt;
    }

    public Instant getCancelledAt() {
        return cancelledAt;
    }

    public Long getCancelledBy() {
        return cancelledBy;
    }

    /** {@code PENDING → IN_PREPARATION}. */
    public void startPreparation() {
        requireStatus(ItemStatus.PENDING, ItemStatus.IN_PREPARATION);
        status = ItemStatus.IN_PREPARATION;
    }

    /** {@code IN_PREPARATION → READY}: queda marcada la hora en que el plato está listo. */
    public void markReady(Instant now) {
        requireStatus(ItemStatus.IN_PREPARATION, ItemStatus.READY);
        status = ItemStatus.READY;
        readyAt = now;
    }

    /** {@code READY → DELIVERED}: el mesero responsable lo entregó. */
    public void markDelivered(Instant now) {
        requireStatus(ItemStatus.READY, ItemStatus.DELIVERED);
        status = ItemStatus.DELIVERED;
        deliveredAt = now;
    }

    /**
     * Cancela el plato desde {@code PENDING}, {@code IN_PREPARATION} o {@code READY}; uno {@code DELIVERED} o ya
     * {@code CANCELLED} no se cancela (Q4). Queda quién y cuándo; deja de contar en el total (RN-08).
     */
    public void cancel(Instant now, long userId) {
        if (status == ItemStatus.DELIVERED || status == ItemStatus.CANCELLED) {
            throw new IllegalStateException("No se cancela un plato " + status);
        }
        status = ItemStatus.CANCELLED;
        cancelledAt = now;
        cancelledBy = userId;
    }

    /**
     * Quita el plato por corrección de un administrador: a diferencia de {@link #cancel}, admite un plato
     * {@code DELIVERED}. Solo uno ya {@code CANCELLED} no se vuelve a quitar. El plato no se borra: queda CANCELLED.
     */
    public void removeByCorrection(Instant now, long userId) {
        if (status == ItemStatus.CANCELLED) {
            throw new IllegalStateException("El plato ya está cancelado");
        }
        status = ItemStatus.CANCELLED;
        cancelledAt = now;
        cancelledBy = userId;
    }

    /** Los estados solo avanzan (DP-03): cualquier otra transición es un error de programación. */
    private void requireStatus(ItemStatus expected, ItemStatus target) {
        if (status != expected) {
            throw new IllegalStateException("No se pasa de " + status + " a " + target);
        }
    }

    /** Subtotal cobrable de la línea; un plato cancelado no se cobra. */
    public long subtotal() {
        return status == ItemStatus.CANCELLED ? 0 : unitPrice * quantity;
    }
}
