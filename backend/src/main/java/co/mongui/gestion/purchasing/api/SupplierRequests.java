package co.mongui.gestion.purchasing.api;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Cuerpos de las peticiones de proveedores. Solo el nombre es obligatorio. */
final class SupplierRequests {

    private SupplierRequests() {
    }

    record Save(
            @NotBlank(message = "El nombre del proveedor es obligatorio.")
            @Size(max = 120, message = "El nombre admite máximo 120 caracteres.") String name,
            @Size(max = 30, message = "La identificación tributaria admite máximo 30 caracteres.") String taxId,
            @Size(max = 80, message = "El contacto admite máximo 80 caracteres.") String contactName,
            @Size(max = 30, message = "El teléfono admite máximo 30 caracteres.")
            @Pattern(regexp = "^[0-9+()\\-\\s]*$", message = "El teléfono solo admite números, espacios y + - ( ).") String phone,
            @Size(max = 120, message = "El correo admite máximo 120 caracteres.")
            @Email(message = "El correo no tiene un formato válido.") String email,
            @Size(max = 150, message = "La dirección admite máximo 150 caracteres.") String address) {
    }

    record Active(@jakarta.validation.constraints.NotNull(message = "Indica si el proveedor queda activo.") Boolean active) {
    }
}
