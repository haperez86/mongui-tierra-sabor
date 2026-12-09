package co.mongui.gestion.purchasing.api;

import java.time.Instant;

import co.mongui.gestion.purchasing.domain.Supplier;

public record SupplierResponse(Long id, String name, String taxId, String contactName, String phone, String email,
        String address, boolean active, Instant createdAt, Instant updatedAt) {

    static SupplierResponse from(Supplier s) {
        return new SupplierResponse(s.getId(), s.getName(), s.getTaxId(), s.getContactName(), s.getPhone(),
                s.getEmail(), s.getAddress(), s.isActive(), s.getCreatedAt(), s.getUpdatedAt());
    }
}
