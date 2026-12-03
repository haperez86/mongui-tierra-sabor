package co.mongui.gestion.tables.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

/**
 * Mesa del salón. El token del QR y el PIN no se guardan: se derivan del secreto del servidor, el id y las versiones
 * {@code qrVersion} y {@code pinVersion}. El número es único solo entre mesas activas.
 */
@Entity
@Table(name = "dining_table")
public class DiningTable {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private int number;

    @Column(nullable = false)
    private int capacity;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "qr_version", nullable = false)
    private int qrVersion = 1;

    @Column(name = "pin_version", nullable = false)
    private int pinVersion = 1;

    @Column(name = "pin_failures", nullable = false)
    private int pinFailures;

    @Column(name = "pin_locked_until")
    private Instant pinLockedUntil;

    @Version
    @Column(nullable = false)
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected DiningTable() {
    }

    public DiningTable(int number, int capacity, Instant createdAt) {
        this.number = number;
        this.capacity = capacity;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public int getNumber() {
        return number;
    }

    public int getCapacity() {
        return capacity;
    }

    public boolean isActive() {
        return active;
    }

    public int getQrVersion() {
        return qrVersion;
    }

    public int getPinVersion() {
        return pinVersion;
    }

    public int getPinFailures() {
        return pinFailures;
    }

    public Instant getPinLockedUntil() {
        return pinLockedUntil;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void changeCapacity(int capacity) {
        this.capacity = capacity;
    }

    /** Activar o desactivar invalida el QR anterior (sube la versión del QR); el PIN no cambia. */
    public void setActive(boolean active) {
        this.active = active;
        this.qrVersion++;
    }

    /** Regenerar el QR invalida el anterior y libera el bloqueo del PIN; el PIN actual se mantiene. */
    public void regenerateQr() {
        this.qrVersion++;
        releasePinLock();
    }

    /** Regenerar el PIN lo cambia y libera el bloqueo; el QR actual se mantiene. */
    public void regeneratePin() {
        this.pinVersion++;
        releasePinLock();
    }

    public boolean isPinLocked(Instant now) {
        return pinLockedUntil != null && pinLockedUntil.isAfter(now);
    }

    public void releasePinLock() {
        this.pinFailures = 0;
        this.pinLockedUntil = null;
    }

    public void registerPinFailure(int maxFailures, Instant lockedUntil) {
        this.pinFailures++;
        if (this.pinFailures >= maxFailures) {
            this.pinLockedUntil = lockedUntil;
            this.pinFailures = 0;
        }
    }
}
