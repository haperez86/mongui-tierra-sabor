package co.mongui.gestion.purchasing.domain;

import java.time.Instant;
import java.time.LocalDate;

import co.mongui.gestion.shared.error.BusinessException;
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
 * Compra a un proveedor. En borrador se edita sin tocar el inventario; al recibirla (una sola vez, con todas sus
 * líneas) entra el stock y la compra queda cerrada: ni se edita ni se cancela. Las líneas viven en
 * {@link PurchaseLine} y se leen por lotes, no como colección, para no cargar ni escribir de más.
 */
@Entity
@Table(name = "purchase")
public class Purchase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "supplier_id", nullable = false)
    private long supplierId;

    @Column(name = "purchase_date", nullable = false)
    private LocalDate purchaseDate;

    @Column(name = "document_number", length = 40)
    private String documentNumber;

    @Column(length = 300)
    private String notes;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private PurchaseStatus status = PurchaseStatus.DRAFT;

    /** Suma de los subtotales de las líneas, en pesos. */
    @Column(nullable = false)
    private long total;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "created_by", nullable = false, updatable = false)
    private long createdBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "received_at")
    private Instant receivedAt;

    @Column(name = "received_by")
    private Long receivedBy;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancelled_by")
    private Long cancelledBy;

    @Version
    private long version;

    protected Purchase() {
    }

    public Purchase(long supplierId, LocalDate purchaseDate, String documentNumber, String notes, long total,
            long userId, Instant now) {
        this.supplierId = supplierId;
        this.purchaseDate = purchaseDate;
        this.documentNumber = documentNumber;
        this.notes = notes;
        this.total = total;
        this.createdAt = now;
        this.createdBy = userId;
        this.updatedAt = now;
    }

    /** Cambia el encabezado de un borrador. */
    public void edit(long supplierId, LocalDate purchaseDate, String documentNumber, String notes, long total,
            Instant now) {
        requireDraft();
        this.supplierId = supplierId;
        this.purchaseDate = purchaseDate;
        this.documentNumber = documentNumber;
        this.notes = notes;
        this.total = total;
        this.updatedAt = now;
    }

    public void markReceived(long userId, Instant now) {
        requireDraft();
        this.status = PurchaseStatus.RECEIVED;
        this.receivedAt = now;
        this.receivedBy = userId;
        this.updatedAt = now;
    }

    public void cancel(long userId, Instant now) {
        requireDraft();
        this.status = PurchaseStatus.CANCELLED;
        this.cancelledAt = now;
        this.cancelledBy = userId;
        this.updatedAt = now;
    }

    public boolean isDraft() {
        return status == PurchaseStatus.DRAFT;
    }

    private void requireDraft() {
        if (status != PurchaseStatus.DRAFT) {
            throw BusinessException.coded(org.springframework.http.HttpStatus.CONFLICT, "PURCHASE_NOT_DRAFT",
                    "La compra ya no es un borrador: no se puede modificar.");
        }
    }

    public Long getId() {
        return id;
    }

    public long getSupplierId() {
        return supplierId;
    }

    public LocalDate getPurchaseDate() {
        return purchaseDate;
    }

    public String getDocumentNumber() {
        return documentNumber;
    }

    public String getNotes() {
        return notes;
    }

    public PurchaseStatus getStatus() {
        return status;
    }

    public long getTotal() {
        return total;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public long getCreatedBy() {
        return createdBy;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public Instant getReceivedAt() {
        return receivedAt;
    }

    public Long getReceivedBy() {
        return receivedBy;
    }

    public Instant getCancelledAt() {
        return cancelledAt;
    }

    public Long getCancelledBy() {
        return cancelledBy;
    }
}
