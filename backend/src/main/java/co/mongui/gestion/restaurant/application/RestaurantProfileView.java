package co.mongui.gestion.restaurant.application;

import java.time.Instant;

import com.fasterxml.jackson.annotation.JsonInclude;

/** Response shapes of the restaurant profile. The logo bytes never travel here: they are served by their own resource. */
public final class RestaurantProfileView {

    private RestaurantProfileView() {
    }

    /** The administrator's view. {@code logoVersion} changes with every upload/removal so clients refresh their copy. */
    public record Profile(String name, @JsonInclude(JsonInclude.Include.NON_NULL) String address,
            @JsonInclude(JsonInclude.Include.NON_NULL) String phone,
            @JsonInclude(JsonInclude.Include.NON_NULL) String email,
            @JsonInclude(JsonInclude.Include.NON_NULL) String receiptFooter, boolean hasLogo,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long logoVersion, Instant updatedAt,
            @JsonInclude(JsonInclude.Include.NON_NULL) String updatedBy) {
    }

    /**
     * What staff need to print their documents. The cashier gets the receipt data; waiter and kitchen only the name (their
     * ticket carries nothing else). The e-mail is never part of it.
     */
    public record Identity(String name, @JsonInclude(JsonInclude.Include.NON_NULL) String address,
            @JsonInclude(JsonInclude.Include.NON_NULL) String phone,
            @JsonInclude(JsonInclude.Include.NON_NULL) String receiptFooter, boolean hasLogo,
            @JsonInclude(JsonInclude.Include.NON_NULL) Long logoVersion) {
    }

    public record LogoContent(String contentType, byte[] data, long version) {
    }
}
