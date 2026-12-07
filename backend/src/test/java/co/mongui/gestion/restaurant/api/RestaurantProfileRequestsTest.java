package co.mongui.gestion.restaurant.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;

import jakarta.validation.Validation;
import jakarta.validation.Validator;

class RestaurantProfileRequestsTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private List<String> errors(RestaurantProfileRequests.Update u) {
        return validator.validate(u).stream().map(v -> v.getPropertyPath() + ": " + v.getMessage()).sorted().toList();
    }

    @Test
    void onlyTheNameIsRequiredEveryOtherFieldIsOptional() {
        assertThat(errors(new RestaurantProfileRequests.Update("La Cava", null, null, null, null))).isEmpty();
        assertThat(errors(new RestaurantProfileRequests.Update("La Cava", "", "", "", ""))).isEmpty();
        assertThat(errors(new RestaurantProfileRequests.Update(null, null, null, null, null))).hasSize(1);
        assertThat(errors(new RestaurantProfileRequests.Update("   ", null, null, null, null))).hasSize(1);
    }

    @Test
    void lengthsAreEnforced() {
        String x = "x".repeat(200);
        var all = errors(new RestaurantProfileRequests.Update(x, x, "1".repeat(31), "a@" + ("b".repeat(50) + ".").repeat(3) + "co", x));
        assertThat(all).hasSize(5);
    }

    @Test
    void phoneAndEmailFormats() {
        assertThat(errors(new RestaurantProfileRequests.Update("A", null, "+57 (601) 123-4567", "info@lacava.co", null))).isEmpty();
        assertThat(errors(new RestaurantProfileRequests.Update("A", null, "llámanos", null, null))).hasSize(1);
        assertThat(errors(new RestaurantProfileRequests.Update("A", null, null, "sin-arroba", null))).hasSize(1);
    }
}
