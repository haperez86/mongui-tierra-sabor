package co.mongui.gestion.restaurant.api;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Request bodies of the restaurant profile. Only the name is required. */
final class RestaurantProfileRequests {

    private RestaurantProfileRequests() {
    }

    record Update(
            @NotBlank(message = "El nombre comercial es obligatorio.")
            @Size(max = 80, message = "El nombre comercial admite máximo 80 caracteres.") String name,
            @Size(max = 150, message = "La dirección admite máximo 150 caracteres.") String address,
            @Size(max = 30, message = "El teléfono admite máximo 30 caracteres.")
            @Pattern(regexp = "^[0-9+()\\-\\s]*$", message = "El teléfono solo admite números, espacios y + - ( ).") String phone,
            @Size(max = 120, message = "El correo admite máximo 120 caracteres.")
            @Email(message = "El correo no tiene un formato válido.") String email,
            @Size(max = 160, message = "El mensaje del comprobante admite máximo 160 caracteres.") String receiptFooter) {
    }
}
