package co.mongui.gestion.restaurant.application;

import java.time.Clock;
import java.time.Instant;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.restaurant.domain.RestaurantLogo;
import co.mongui.gestion.restaurant.domain.RestaurantProfile;
import co.mongui.gestion.restaurant.infrastructure.RestaurantLogoRepository;
import co.mongui.gestion.restaurant.infrastructure.RestaurantProfileRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * The profile of this installation (single row). Reading never fails on a fresh install: if the row is missing it is
 * created with the current Monguí values, and an existing profile is never overwritten. Who changed it and when is kept
 * in {@code updated_by}/{@code updated_at}.
 */
@Service
public class RestaurantProfileService {

    public static final String NO_LOGO = "El restaurante no tiene logo.";

    private final RestaurantProfileRepository profiles;
    private final RestaurantLogoRepository logos;
    private final AppUserRepository users;
    private final Clock clock;

    public RestaurantProfileService(RestaurantProfileRepository profiles, RestaurantLogoRepository logos,
            AppUserRepository users, Clock clock) {
        this.profiles = profiles;
        this.logos = logos;
        this.users = users;
        this.clock = clock;
    }

    /** The profile row; created with the defaults only when it does not exist yet. */
    private RestaurantProfile current() {
        return profiles.findById(RestaurantProfile.ID)
                .orElseGet(() -> profiles.save(RestaurantProfile.defaults(Instant.now(clock))));
    }

    @Transactional
    public RestaurantProfileView.Profile get() {
        return view(current());
    }

    @Transactional
    public RestaurantProfileView.Profile update(long userId, String name, String address, String phone, String email,
            String receiptFooter) {
        RestaurantProfile profile = current();
        profile.update(name.trim(), clean(address), clean(phone), clean(email), clean(receiptFooter), userId,
                Instant.now(clock));
        return view(profiles.save(profile));
    }

    /** What staff may see: the cashier the receipt data, everyone else only the name (and whether there is a logo). */
    @Transactional
    public RestaurantProfileView.Identity identity(boolean receiptData) {
        RestaurantProfile p = current();
        Long version = p.getLogoUpdatedAt() == null ? null : p.getLogoUpdatedAt().toEpochMilli();
        return new RestaurantProfileView.Identity(p.getName(), receiptData ? p.getAddress() : null,
                receiptData ? p.getPhone() : null, receiptData ? p.getReceiptFooter() : null, version != null, version);
    }

    @Transactional
    public RestaurantProfileView.Profile saveLogo(long userId, byte[] data) {
        String type = LogoValidator.validate(data);
        Instant now = Instant.now(clock);
        RestaurantLogo logo = logos.findById(RestaurantProfile.ID).orElse(null);
        if (logo == null) {
            logos.save(new RestaurantLogo(type, data, now));
        } else {
            logo.replace(type, data, now);
            logos.save(logo);
        }
        RestaurantProfile profile = current();
        profile.logoChanged(userId, now);
        return view(profiles.save(profile));
    }

    @Transactional
    public RestaurantProfileView.Profile deleteLogo(long userId) {
        logos.deleteById(RestaurantProfile.ID);
        RestaurantProfile profile = current();
        profile.logoRemoved(userId, Instant.now(clock));
        return view(profiles.save(profile));
    }

    /** @throws BusinessException 404 when there is no logo */
    @Transactional(readOnly = true)
    public RestaurantProfileView.LogoContent logo() {
        RestaurantLogo logo = logos.findById(RestaurantProfile.ID)
                .orElseThrow(() -> BusinessException.notFound(NO_LOGO));
        return new RestaurantProfileView.LogoContent(logo.getContentType(), logo.getData(),
                logo.getUpdatedAt().toEpochMilli());
    }

    private RestaurantProfileView.Profile view(RestaurantProfile p) {
        String by = p.getUpdatedBy() == null ? null
                : users.findById(p.getUpdatedBy()).map(u -> u.getFullName()).orElse(null);
        return new RestaurantProfileView.Profile(p.getName(), p.getAddress(), p.getPhone(), p.getEmail(),
                p.getReceiptFooter(), p.getLogoUpdatedAt() != null,
                p.getLogoUpdatedAt() == null ? null : p.getLogoUpdatedAt().toEpochMilli(), p.getUpdatedAt(), by);
    }

    /** Optional text: trimmed, and blank means "not set". */
    private static String clean(String value) {
        if (value == null) {
            return null;
        }
        String t = value.trim();
        return t.isEmpty() ? null : t;
    }
}
