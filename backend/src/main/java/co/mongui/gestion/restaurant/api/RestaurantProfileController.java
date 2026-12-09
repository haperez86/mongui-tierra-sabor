package co.mongui.gestion.restaurant.api;

import java.io.IOException;
import java.time.Duration;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import co.mongui.gestion.restaurant.application.LogoValidator;
import co.mongui.gestion.restaurant.application.RestaurantProfileService;
import co.mongui.gestion.restaurant.application.RestaurantProfileView;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/**
 * Restaurant profile. The administrator reads and changes everything; staff (all four roles, authenticated) only read the
 * identity they need to print and the logo. There is no public endpoint.
 */
@RestController
@RequestMapping("/api/v1/restaurant-profile")
class RestaurantProfileController {

    private final RestaurantProfileService service;

    RestaurantProfileController(RestaurantProfileService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    RestaurantProfileView.Profile get() {
        return service.get();
    }

    @PutMapping
    @PreAuthorize("hasRole('ADMIN')")
    RestaurantProfileView.Profile update(@Valid @RequestBody RestaurantProfileRequests.Update body,
            @AuthenticationPrincipal Jwt jwt) {
        return service.update(CurrentUser.id(jwt), body.name(), body.address(), body.phone(), body.email(),
                body.receiptFooter());
    }

    /** What the signed-in role needs for its documents: the cashier the receipt data, the rest only the name. */
    @GetMapping("/identity")
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER', 'WAITER', 'KITCHEN')")
    RestaurantProfileView.Identity identity(Authentication authentication) {
        boolean receiptData = CurrentUser.hasRole(authentication, "ADMIN") || CurrentUser.hasRole(authentication, "CASHIER");
        return service.identity(receiptData);
    }

    @PutMapping(value = "/logo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasRole('ADMIN')")
    RestaurantProfileView.Profile uploadLogo(@RequestPart("file") MultipartFile file, @AuthenticationPrincipal Jwt jwt)
            throws IOException {
        if (file.getSize() > LogoValidator.MAX_BYTES) {
            throw LogoValidator.tooLarge();
        }
        return service.saveLogo(CurrentUser.id(jwt), file.getBytes());
    }

    @DeleteMapping("/logo")
    @PreAuthorize("hasRole('ADMIN')")
    RestaurantProfileView.Profile deleteLogo(@AuthenticationPrincipal Jwt jwt) {
        return service.deleteLogo(CurrentUser.id(jwt));
    }

    /** The logo bytes, with the type detected at upload. Authenticated staff only; private caching, revalidated by ETag. */
    @GetMapping("/logo")
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER', 'WAITER', 'KITCHEN')")
    ResponseEntity<byte[]> logo() {
        RestaurantProfileView.LogoContent logo = service.logo();
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(logo.contentType()))
                .header("X-Content-Type-Options", "nosniff")
                .eTag("\"" + logo.version() + "\"")
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate().mustRevalidate())
                .body(logo.data());
    }
}
