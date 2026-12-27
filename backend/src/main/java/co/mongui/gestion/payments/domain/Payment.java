package co.mongui.gestion.payments.domain;

import java.time.Instant;
import java.util.List;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;

/** Un pago de una cuenta; con abonos hay varios y {@code total} es el valor de este. Solo cambia al anularlo ({@link #voidPayment}); ningún otro dato se modifica. */
@Entity
@Table(name = "payment")
public class Payment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "account_id", nullable = false, updatable = false)
    private Long accountId;

    @Column(nullable = false, updatable = false)
    private long total;

    @Column(name = "idempotency_key", nullable = false, updatable = false)
    private String idempotencyKey;

    @Column(name = "cashier_id", nullable = false, updatable = false)
    private Long cashierId;

    @Column(name = "paid_at", nullable = false, updatable = false)
    private Instant paidAt;

    /** Caja abierta en la que se cobró (E8). Nulo solo en pagos anteriores a la caja. */
    @Column(name = "cash_session_id", updatable = false)
    private Long cashSessionId;

    /** ACTIVE cuenta en ventas y caja; VOIDED (anulado por el administrador) no cuenta en ningún informe. */
    @Column(nullable = false)
    private String status = "ACTIVE";

    @Column(name = "voided_at")
    private Instant voidedAt;

    @Column(name = "voided_by")
    private Long voidedBy;

    /** Saldo de la cuenta justo después de este pago; nulo en pagos anteriores a los abonos. */
    @Column(name = "balance_after", updatable = false)
    private Long balanceAfter;

    @OneToMany(cascade = CascadeType.ALL, fetch = FetchType.EAGER)
    @JoinColumn(name = "payment_id", nullable = false, updatable = false)
    private List<PaymentLine> lines;

    protected Payment() {
    }

    public Payment(Long accountId, long total, String idempotencyKey, Long cashierId, Instant paidAt,
            Long cashSessionId, List<PaymentLine> lines) {
        this.accountId = accountId;
        this.total = total;
        this.idempotencyKey = idempotencyKey;
        this.cashierId = cashierId;
        this.paidAt = paidAt;
        this.cashSessionId = cashSessionId;
        this.lines = List.copyOf(lines);
    }

    public Payment(Long accountId, long total, String idempotencyKey, Long cashierId, Instant paidAt,
            Long cashSessionId, List<PaymentLine> lines, long balanceAfter) {
        this(accountId, total, idempotencyKey, cashierId, paidAt, cashSessionId, lines);
        this.balanceAfter = balanceAfter;
    }

    public Long getBalanceAfter() {
        return balanceAfter;
    }

    public Long getId() {
        return id;
    }

    public Long getAccountId() {
        return accountId;
    }

    public long getTotal() {
        return total;
    }

    public String getIdempotencyKey() {
        return idempotencyKey;
    }

    public Long getCashierId() {
        return cashierId;
    }

    public Instant getPaidAt() {
        return paidAt;
    }

    public boolean isVoided() {
        return "VOIDED".equals(status);
    }

    public Instant getVoidedAt() {
        return voidedAt;
    }

    /** Anula el pago: no se borra, deja de contar en ventas y en el efectivo esperado de su caja. */
    public void voidPayment(Instant now, long userId) {
        if (isVoided()) {
            throw new IllegalStateException("El pago ya está anulado");
        }
        status = "VOIDED";
        voidedAt = now;
        voidedBy = userId;
    }

    public Long getCashSessionId() {
        return cashSessionId;
    }

    public List<PaymentLine> getLines() {
        return lines;
    }
}
