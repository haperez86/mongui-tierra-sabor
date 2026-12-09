package co.mongui.gestion.purchasing.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

/** Proveedor. Nunca se borra: las compras lo referencian, así que se desactiva. */
@Entity
@Table(name = "supplier")
public class Supplier {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String name;

    /** Identificación tributaria (NIT u otra); opcional. */
    @Column(name = "tax_id", length = 30)
    private String taxId;

    @Column(name = "contact_name", length = 80)
    private String contactName;

    @Column(length = 30)
    private String phone;

    @Column(length = 120)
    private String email;

    @Column(length = 150)
    private String address;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "updated_by", nullable = false)
    private long updatedBy;

    @Version
    private long version;

    protected Supplier() {
    }

    public Supplier(String name, String taxId, String contactName, String phone, String email, String address,
            long userId, Instant now) {
        this.name = name;
        this.taxId = taxId;
        this.contactName = contactName;
        this.phone = phone;
        this.email = email;
        this.address = address;
        this.createdAt = now;
        this.updatedAt = now;
        this.updatedBy = userId;
    }

    public void edit(String name, String taxId, String contactName, String phone, String email, String address,
            long userId, Instant now) {
        this.name = name;
        this.taxId = taxId;
        this.contactName = contactName;
        this.phone = phone;
        this.email = email;
        this.address = address;
        touch(userId, now);
    }

    public void setActive(boolean active, long userId, Instant now) {
        this.active = active;
        touch(userId, now);
    }

    private void touch(long userId, Instant now) {
        this.updatedAt = now;
        this.updatedBy = userId;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public String getTaxId() {
        return taxId;
    }

    public String getContactName() {
        return contactName;
    }

    public String getPhone() {
        return phone;
    }

    public String getEmail() {
        return email;
    }

    public String getAddress() {
        return address;
    }

    public boolean isActive() {
        return active;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
