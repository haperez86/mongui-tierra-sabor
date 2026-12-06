package co.mongui.gestion.cash.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Cantidad contada de una denominación en el arqueo de un turno (una fila por denominación). */
@Entity
@Table(name = "cash_count")
public class CashCount {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "cash_session_id", nullable = false, updatable = false)
    private Long cashSessionId;

    @Column(nullable = false, updatable = false)
    private int denomination;

    @Column(nullable = false)
    private int quantity;

    protected CashCount() {
    }

    public CashCount(Long cashSessionId, int denomination, int quantity) {
        this.cashSessionId = cashSessionId;
        this.denomination = denomination;
        this.quantity = quantity;
    }

    public int getDenomination() {
        return denomination;
    }

    public int getQuantity() {
        return quantity;
    }

    public void setQuantity(int quantity) {
        this.quantity = quantity;
    }

    /** Valor de la fila en pesos. */
    public long subtotal() {
        return (long) denomination * quantity;
    }
}
