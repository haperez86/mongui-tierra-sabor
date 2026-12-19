package co.mongui.gestion.accounts.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Rastro inmutable de una liberación de mesa: quién la liberó, cuándo, por qué, qué se canceló y qué platos quedaron
 * entregados sin cobrar (con su valor). Una fila por cuenta liberada; nunca se modifica ni se borra.
 */
@Entity
@Table(name = "table_release_audit")
public class TableReleaseAudit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "table_id", nullable = false, updatable = false)
    private Long tableId;

    @Column(name = "account_id", nullable = false, updatable = false)
    private Long accountId;

    @Column(name = "ticket_number", nullable = false, updatable = false)
    private long ticketNumber;

    @Column(name = "previous_waiter_id", nullable = false, updatable = false)
    private Long previousWaiterId;

    @Column(name = "released_by", nullable = false, updatable = false)
    private Long releasedBy;

    @Column(name = "released_at", nullable = false, updatable = false)
    private Instant releasedAt;

    @Column(updatable = false)
    private String reason;

    @Column(nullable = false, updatable = false)
    private boolean forced;

    @Column(name = "cancelled_items", nullable = false, updatable = false)
    private int cancelledItems;

    @Column(name = "delivered_unpaid_items", nullable = false, updatable = false)
    private int deliveredUnpaidItems;

    @Column(name = "delivered_unpaid_total", nullable = false, updatable = false)
    private long deliveredUnpaidTotal;

    protected TableReleaseAudit() {
    }

    public TableReleaseAudit(Account account, long releasedBy, Instant releasedAt, String reason, boolean forced,
            int cancelledItems, int deliveredUnpaidItems, long deliveredUnpaidTotal) {
        this.tableId = account.getTableId();
        this.accountId = account.getId();
        this.ticketNumber = account.getTicketNumber();
        this.previousWaiterId = account.getWaiterId();
        this.releasedBy = releasedBy;
        this.releasedAt = releasedAt;
        this.reason = reason;
        this.forced = forced;
        this.cancelledItems = cancelledItems;
        this.deliveredUnpaidItems = deliveredUnpaidItems;
        this.deliveredUnpaidTotal = deliveredUnpaidTotal;
    }

    public Long getId() {
        return id;
    }

    public Long getTableId() {
        return tableId;
    }

    public Long getAccountId() {
        return accountId;
    }

    public long getTicketNumber() {
        return ticketNumber;
    }

    public Long getPreviousWaiterId() {
        return previousWaiterId;
    }

    public Long getReleasedBy() {
        return releasedBy;
    }

    public Instant getReleasedAt() {
        return releasedAt;
    }

    public String getReason() {
        return reason;
    }

    public boolean isForced() {
        return forced;
    }

    public int getCancelledItems() {
        return cancelledItems;
    }

    public int getDeliveredUnpaidItems() {
        return deliveredUnpaidItems;
    }

    public long getDeliveredUnpaidTotal() {
        return deliveredUnpaidTotal;
    }
}
