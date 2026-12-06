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

    protected PaymentLine() {
    }

    public PaymentLine(String methodCode, long amount) {
        this.methodCode = methodCode;
        this.amount = amount;
    }

    public String getMethodCode() {
        return methodCode;
    }

    public long getAmount() {
        return amount;
    }
}
