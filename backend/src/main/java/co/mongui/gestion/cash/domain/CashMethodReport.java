package co.mongui.gestion.cash.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Valor que el administrador verificó de un medio electrónico (Nequi, Daviplata...) en el arqueo de un turno. No es
 * efectivo del cajón: se compara con las ventas registradas por ese medio y nunca entra en el efectivo esperado.
 */
@Entity
@Table(name = "cash_method_report")
public class CashMethodReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "cash_session_id", nullable = false, updatable = false)
    private Long cashSessionId;

    @Column(name = "method_code", nullable = false, updatable = false)
    private String methodCode;

    @Column(name = "reported_amount", nullable = false)
    private long reportedAmount;

    protected CashMethodReport() {
    }

    public CashMethodReport(Long cashSessionId, String methodCode, long reportedAmount) {
        this.cashSessionId = cashSessionId;
        this.methodCode = methodCode;
        this.reportedAmount = reportedAmount;
    }

    public String getMethodCode() {
        return methodCode;
    }

    public long getReportedAmount() {
        return reportedAmount;
    }

    public void setReportedAmount(long reportedAmount) {
        this.reportedAmount = reportedAmount;
    }
}
