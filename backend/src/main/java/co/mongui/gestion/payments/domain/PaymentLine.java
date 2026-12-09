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

    /**
     * Efectivo que entregó el cliente (solo líneas en efectivo). {@code amount} es lo aplicado a la cuenta; esto es lo que
     * el cliente puso en la mano. Nulo en los pagos históricos, donde nunca se guardó, y en los medios digitales.
     */
    @Column(name = "cash_received_amount", updatable = false)
    private Long cashReceivedAmount;

    protected PaymentLine() {
    }

    public PaymentLine(String methodCode, long amount) {
        this(methodCode, amount, null, null);
    }

    public PaymentLine(String methodCode, long amount, String reference) {
        this(methodCode, amount, reference, null);
    }

    public PaymentLine(String methodCode, long amount, String reference, Long cashReceivedAmount) {
        this.methodCode = methodCode;
        this.amount = amount;
        this.reference = reference;
        this.cashReceivedAmount = cashReceivedAmount;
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

    public Long getCashReceivedAmount() {
        return cashReceivedAmount;
    }

    /** Cambio devuelto, derivado y nunca guardado: efectivo recibido menos lo aplicado. Nulo si no se guardó el recibido. */
    public Long getCashChange() {
        return cashReceivedAmount == null ? null : cashReceivedAmount - amount;
    }
}
