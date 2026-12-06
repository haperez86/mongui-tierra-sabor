package co.mongui.gestion.payments.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Medio de pago (efectivo, Nequi, tarjeta...). Se siembra en V10; su administración es E7-7 (fuera de E7 mínimo). */
@Entity
@Table(name = "payment_method")
public class PaymentMethod {

    @Id
    private String code;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private boolean active;

    @Column(name = "is_cash", nullable = false)
    private boolean cash;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    protected PaymentMethod() {
    }

    public PaymentMethod(String code, String name, boolean active, boolean cash, int sortOrder) {
        this.code = code;
        this.name = name;
        this.active = active;
        this.cash = cash;
        this.sortOrder = sortOrder;
    }

    public String getCode() {
        return code;
    }

    public String getName() {
        return name;
    }

    public boolean isActive() {
        return active;
    }

    public boolean isCash() {
        return cash;
    }

    public int getSortOrder() {
        return sortOrder;
    }
}
