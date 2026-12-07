package co.mongui.gestion.payments.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Parte de un pago hecha con un medio. La suma de las líneas es el total del pago. */
@Entity
@Table(name = "payment_line")
public class PaymentLine {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "method_code", nullable = false, updatable = false)
    private String methodCode;

    @Column(nullable = false, updatable = false)
    private long amount;

    /** Referencia de la transacción de esta línea (Nequi, Daviplata, transferencia, tarjeta). Nula en el efectivo y en pagos históricos. */
    @Column(updatable = false)
    private String reference;

    protected PaymentLine() {
    }

    public PaymentLine(String methodCode, long amount) {
        this(methodCode, amount, null);
    }

    public PaymentLine(String methodCode, long amount, String reference) {
        this.methodCode = methodCode;
        this.amount = amount;
        this.reference = reference;
    }

    public String getMethodCode() {
        return methodCode;
    }

    public long getAmount() {
        return amount;
    }

    public String getReference() {
        return reference;
    }
}
