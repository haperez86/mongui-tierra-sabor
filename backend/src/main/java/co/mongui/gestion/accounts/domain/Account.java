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

/**
 * Cuenta de una mesa. El responsable ({@code waiterId}) es quien la abre. {@code version} NO es un control de
 * concurrencia: es la versión de lo cobrable. Solo sube cuando cambia lo cobrable o el estado de la cuenta (comanda
 * agregada, plato cancelado, solicitar cierre o reabrir); las transiciones de preparación y entrega no la suben. Las
 * modificaciones concurrentes se serializan con el bloqueo de la fila de la cuenta.
 */
@Entity
@Table(name = "account")
public class Account {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "table_id", nullable = false, updatable = false)
    private Long tableId;

    @Column(name = "ticket_number", nullable = false, updatable = false)
    private long ticketNumber;

    @Column(name = "waiter_id", nullable = false, updatable = false)
    private Long waiterId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private AccountStatus status;

    @Column(name = "opened_at", nullable = false, updatable = false)
    private Instant openedAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    /** Saldo no cobrado de una cuenta abonada que el administrador cerró; no es venta ni efectivo. */
    @Column(name = "written_off_amount")
    private Long writtenOffAmount;

    @Column(nullable = false)
    private long version;

    protected Account() {
    }

    public Account(Long tableId, long ticketNumber, Long waiterId, Instant openedAt) {
        this.tableId = tableId;
        this.ticketNumber = ticketNumber;
        this.waiterId = waiterId;
        this.status = AccountStatus.OPEN;
        this.openedAt = openedAt;
        this.version = 1;
    }

    public Long getId() {
        return id;
    }

    public Long getTableId() {
        return tableId;
    }

    public long getTicketNumber() {
        return ticketNumber;
    }

    public Long getWaiterId() {
        return waiterId;
    }

    public AccountStatus getStatus() {
        return status;
    }

    public Instant getOpenedAt() {
        return openedAt;
    }

    public Instant getClosedAt() {
        return closedAt;
    }

    public long getVersion() {
        return version;
    }

    /** Viva: ni cobrada ni cancelada; es la única que ocupa la mesa. */
    public boolean isLive() {
        return status == AccountStatus.OPEN || status == AccountStatus.PAYMENT_REQUESTED;
    }

    public boolean isResponsible(long userId) {
        return waiterId == userId;
    }

    /** Una comanda nueva cambia lo cobrable: sube la versión. Solo una cuenta {@code OPEN} admite comandas (RN-03). */
    public void registerCommand() {
        if (status != AccountStatus.OPEN) {
            throw new IllegalStateException("Solo una cuenta OPEN admite comandas: " + status);
        }
        version++;
    }

    /** Cancelar un plato cambia lo cobrable: sube la versión. Solo una cuenta {@code OPEN} admite cancelaciones (Q1). */
    public void registerCancellation() {
        if (status != AccountStatus.OPEN) {
            throw new IllegalStateException("Solo una cuenta OPEN admite cancelaciones: " + status);
        }
        version++;
    }

    /** {@code OPEN → PAYMENT_REQUESTED}: cambia el estado de la cuenta, así que sube la versión de lo cobrable. */
    public void requestClose() {
        if (status != AccountStatus.OPEN) {
            throw new IllegalStateException("Solo una cuenta OPEN pasa a PAYMENT_REQUESTED: " + status);
        }
        status = AccountStatus.PAYMENT_REQUESTED;
        version++;
    }

    /**
     * {@code PAYMENT_REQUESTED → CLOSED}: el cobro cerró la cuenta. Fija {@code closedAt} (el CHECK de la base exige
     * que {@code CLOSED} y {@code closed_at} vayan juntos) y sube la versión. La mesa queda libre porque la ocupación
     * se calcula con las cuentas no cerradas.
     */
    public void close(Instant now) {
        if (status != AccountStatus.PAYMENT_REQUESTED) {
            throw new IllegalStateException("Solo una cuenta PAYMENT_REQUESTED se cierra: " + status);
        }
        status = AccountStatus.CLOSED;
        closedAt = now;
        version++;
    }

    /** {@code PAYMENT_REQUESTED → OPEN}: vuelve a admitir comandas; sube la versión. */
    public void reopen() {
        if (status != AccountStatus.PAYMENT_REQUESTED) {
            throw new IllegalStateException("Solo una cuenta PAYMENT_REQUESTED se reabre: " + status);
        }
        status = AccountStatus.OPEN;
        version++;
    }

    /**
     * {@code CLOSED → VOIDED}: el administrador anuló una cuenta ya cobrada. Conserva {@code closedAt} y sube la
     * versión. Cualquier otro estado no se anula.
     */
    public void voidPaid() {
        if (status != AccountStatus.CLOSED) {
            throw new IllegalStateException("Solo una cuenta CLOSED se anula: " + status);
        }
        status = AccountStatus.VOIDED;
        version++;
    }

    /** Quitar un plato por corrección cambia lo cobrable en una cuenta OPEN o PAYMENT_REQUESTED: sube la versión. */
    public void registerCorrection() {
        if (!isLive()) {
            throw new IllegalStateException("Solo una cuenta viva admite correcciones: " + status);
        }
        version++;
    }

    /** Un abono que deja saldo: la cuenta sigue en cobro, pero lo cobrable cambió y sube la versión. */
    public void registerPayment() {
        if (status != AccountStatus.PAYMENT_REQUESTED) {
            throw new IllegalStateException("Solo una cuenta PAYMENT_REQUESTED recibe abonos: " + status);
        }
        version++;
    }

    /** Libera la mesa de una cuenta abonada dejando {@code balance} como saldo no cobrado. */
    public void writeOff(Instant now, long balance) {
        release(now);
        writtenOffAmount = balance;
    }

    /**
     * Cierra como pagada, desde {@code OPEN} o {@code PAYMENT_REQUESTED}, una cuenta cuyos abonos ya cubren lo
     * entregado: no hay pérdida.
     */
    public void closeAsPaid(Instant now) {
        if (!isLive()) {
            throw new IllegalStateException("Solo una cuenta viva se cierra: " + status);
        }
        status = AccountStatus.CLOSED;
        closedAt = now;
        version++;
    }

    public Long getWrittenOffAmount() {
        return writtenOffAmount;
    }

    /**
     * {@code OPEN | PAYMENT_REQUESTED → CANCELLED}: la mesa se liberó sin cobro. Fija {@code closedAt} (el CHECK de la
     * base lo exige junto con {@code CANCELLED}) y sube la versión. Sobre una cuenta ya terminal no hay transición.
     */
    public void release(Instant now) {
        if (status != AccountStatus.OPEN && status != AccountStatus.PAYMENT_REQUESTED) {
            throw new IllegalStateException("Solo una cuenta OPEN o PAYMENT_REQUESTED se libera: " + status);
        }
        status = AccountStatus.CANCELLED;
        closedAt = now;
        version++;
    }
}
