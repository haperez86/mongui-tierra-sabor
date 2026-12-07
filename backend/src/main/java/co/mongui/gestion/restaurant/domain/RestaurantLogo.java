package co.mongui.gestion.restaurant.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** El logo de la instalación (una sola imagen pequeña, ya validada). Se lee solo al servirlo. */
@Entity
@Table(name = "restaurant_logo")
public class RestaurantLogo {

    @Id
    private Short id;

    @Column(name = "content_type", nullable = false)
    private String contentType;

    @Column(nullable = false)
    private byte[] data;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected RestaurantLogo() {
    }

    public RestaurantLogo(String contentType, byte[] data, Instant updatedAt) {
        this.id = RestaurantProfile.ID;
        this.contentType = contentType;
        this.data = data;
        this.updatedAt = updatedAt;
    }

    public void replace(String contentType, byte[] data, Instant updatedAt) {
        this.contentType = contentType;
        this.data = data;
        this.updatedAt = updatedAt;
    }

    public String getContentType() {
        return contentType;
    }

    public byte[] getData() {
        return data;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
