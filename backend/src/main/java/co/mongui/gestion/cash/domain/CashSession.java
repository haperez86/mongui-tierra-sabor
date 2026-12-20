package co.mongui.gestion.cash.domain;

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
 * Turno de caja (apertura con base, cobros en efectivo, movimientos, arqueo y cierre). Importes en pesos enteros.
 * {@code countSavedAt} y {@code countExpected} son el último arqueo guardado y el efectivo esperado en ese momento:
 * al cerrar, si el esperado cambió, el conteo ya no es vigente ({@code COUNT_STALE}).
 */
@Entity
@Table(name = "cash_session")
public class CashSession {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private CashSessionStatus status;

    @Column(name = "opening_amount", nullable = false, updatable = false)
    private long openingAmount;

    @Column(name = "opened_by", nullable = false, updatable = false)
    private Long openedBy;

    @Column(name = "opened_at", nullable = false, updatable = false)
    private Instant openedAt;

    @Column(name = "closed_by")
    private Long closedBy;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "expected_cash")
    private Long expectedCash;

    @Column(name = "counted_cash")
    private Long countedCash;

    private Long difference;

    private String observations;

    @Column(name = "count_saved_at")
    private Instant countSavedAt;

    @Column(name = "count_expected")
    private Long countExpected;

    /** Control de concurrencia: sube con cada bloqueo del turno (cobro, movimiento, arqueo, cierre) y al anularlo. */
    @jakarta.persistence.Version
    @Column(nullable = false)
    private long version;

    @Column(name = "voided_at")
    private Instant voidedAt;

    @Column(name = "voided_by")
    private Long voidedBy;

    protected CashSession() {
    }

    public static CashSession open(long openingAmount, Long openedBy, Instant now) {
        CashSession s = new CashSession();
        s.status = CashSessionStatus.OPEN;
        s.openingAmount = openingAmount;
        s.openedBy = openedBy;
        s.openedAt = now;
        return s;
    }

    /** Guarda el arqueo: cuándo, observaciones y el efectivo esperado en ese momento. Solo un turno abierto. */
    public void recordCount(String observations, Instant now, long expectedAtCount) {
        requireOpen();
        this.observations = observations;
        this.countSavedAt = now;
        this.countExpected = expectedAtCount;
    }

    /** Cierra el turno con lo esperado y lo contado; la diferencia es contado - esperado. Solo un turno abierto. */
    public void close(Long userId, Instant now, long expected, long counted) {
        requireOpen();
        this.status = CashSessionStatus.CLOSED;
        this.closedBy = userId;
        this.closedAt = now;
        this.expectedCash = expected;
        this.countedCash = counted;
        this.difference = counted - expected;
    }

    /** Anula el turno (abierto o cerrado, sin cobros activos: lo comprueba el servicio). Conserva sus datos. */
    public void voidSession(Long userId, Instant now) {
        if (status == CashSessionStatus.VOIDED) {
            throw new IllegalStateException("El turno ya está anulado");
        }
        this.status = CashSessionStatus.VOIDED;
        this.voidedBy = userId;
        this.voidedAt = now;
    }

    public long getVersion() {
        return version;
    }

    public Instant getVoidedAt() {
        return voidedAt;
    }

    private void requireOpen() {
        if (status != CashSessionStatus.OPEN) {
            throw new IllegalStateException("El turno no está abierto: " + status);
        }
    }

    public Long getId() {
        return id;
    }

    public CashSessionStatus getStatus() {
        return status;
    }

    public long getOpeningAmount() {
        return openingAmount;
    }

    public Long getOpenedBy() {
        return openedBy;
    }

    public Instant getOpenedAt() {
        return openedAt;
    }

    public Long getClosedBy() {
        return closedBy;
    }

    public Instant getClosedAt() {
        return closedAt;
    }

    public Long getExpectedCash() {
        return expectedCash;
    }

    public Long getCountedCash() {
        return countedCash;
    }

    public Long getDifference() {
        return difference;
    }

    public String getObservations() {
        return observations;
    }

    public Instant getCountSavedAt() {
        return countSavedAt;
    }

    public Long getCountExpected() {
        return countExpected;
    }
}
