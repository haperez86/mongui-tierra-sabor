package co.mongui.gestion.restaurant.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Identidad comercial de esta instalación: una sola fila (id = 1). El logo vive en {@link RestaurantLogo}. */
@Entity
@Table(name = "restaurant_profile")
public class RestaurantProfile {

    public static final short ID = 1;
    public static final String DEFAULT_NAME = "Monguí Tierra y Sabor";

    @Id
    private Short id;

    @Column(nullable = false)
    private String name;

    private String address;

    private String phone;

    private String email;

    @Column(name = "receipt_footer")
    private String receiptFooter;

    @Column(name = "logo_updated_at")
    private Instant logoUpdatedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "updated_by")
    private Long updatedBy;

    protected RestaurantProfile() {
    }

    /** Perfil inicial con los valores actuales de Monguí; solo se usa si la fila no existe. */
    public static RestaurantProfile defaults(Instant now) {
        RestaurantProfile p = new RestaurantProfile();
        p.id = ID;
        p.name = DEFAULT_NAME;
        p.updatedAt = now;
        return p;
    }

    public void update(String name, String address, String phone, String email, String receiptFooter, long userId,
            Instant now) {
        this.name = name;
        this.address = address;
        this.phone = phone;
        this.email = email;
        this.receiptFooter = receiptFooter;
        touch(userId, now);
    }

    public void logoChanged(long userId, Instant now) {
        this.logoUpdatedAt = now;
        touch(userId, now);
    }

    public void logoRemoved(long userId, Instant now) {
        this.logoUpdatedAt = null;
        touch(userId, now);
    }

    private void touch(long userId, Instant now) {
        this.updatedBy = userId;
        this.updatedAt = now;
    }

    public String getName() {
        return name;
    }

    public String getAddress() {
        return address;
    }

    public String getPhone() {
        return phone;
    }

    public String getEmail() {
        return email;
    }

    public String getReceiptFooter() {
        return receiptFooter;
    }

    public Instant getLogoUpdatedAt() {
        return logoUpdatedAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public Long getUpdatedBy() {
        return updatedBy;
    }
}
