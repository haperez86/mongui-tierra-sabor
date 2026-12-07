package co.mongui.gestion.restaurant.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.restaurant.domain.RestaurantLogo;
import co.mongui.gestion.restaurant.domain.RestaurantProfile;
import co.mongui.gestion.restaurant.infrastructure.RestaurantLogoRepository;
import co.mongui.gestion.restaurant.infrastructure.RestaurantProfileRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

class RestaurantProfileServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-07T15:00:00Z");
    private RestaurantProfileRepository profiles;
    private RestaurantLogoRepository logos;
    private AppUserRepository users;
    private RestaurantProfileService service;
    private RestaurantProfile stored;

    @BeforeEach
    void setUp() {
        profiles = mock(RestaurantProfileRepository.class);
        logos = mock(RestaurantLogoRepository.class);
        users = mock(AppUserRepository.class);
        stored = RestaurantProfile.defaults(NOW.minusSeconds(3600));
        when(profiles.findById(RestaurantProfile.ID)).thenAnswer(i -> Optional.of(stored));
        when(profiles.save(any())).thenAnswer(i -> i.getArgument(0));
        AppUser admin = mock(AppUser.class);
        when(admin.getFullName()).thenReturn("Administrador demo");
        when(users.findById(1L)).thenReturn(Optional.of(admin));
        service = new RestaurantProfileService(profiles, logos, users, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static byte[] png() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(30, 30, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }

    @Test
    void aFreshInstallationWorksWithTheCurrentMonguiValues() {
        var view = service.get();
        assertThat(view.name()).isEqualTo("Monguí Tierra y Sabor");
        assertThat(view.address()).isNull();
        assertThat(view.hasLogo()).isFalse();
        verify(profiles, never()).save(any()); // reading an existing row never writes
    }

    @Test
    void ifTheRowIsMissingItIsCreatedWithTheDefaultsAndNotOverwrittenLater() {
        when(profiles.findById(RestaurantProfile.ID)).thenReturn(Optional.empty());
        var view = service.get();
        assertThat(view.name()).isEqualTo(RestaurantProfile.DEFAULT_NAME);
        verify(profiles).save(any(RestaurantProfile.class));
    }

    @Test
    void updateTrimsTextTurnsBlanksIntoNullAndRecordsWhoAndWhen() {
        var view = service.update(1L, "  La Cava del Sol ", " Calle 1 # 2-3 ", "  ", "info@lacava.co", "");
        assertThat(view.name()).isEqualTo("La Cava del Sol");
        assertThat(view.address()).isEqualTo("Calle 1 # 2-3");
        assertThat(view.phone()).isNull();
        assertThat(view.email()).isEqualTo("info@lacava.co");
        assertThat(view.receiptFooter()).isNull();
        assertThat(view.updatedBy()).isEqualTo("Administrador demo");
        assertThat(view.updatedAt()).isEqualTo(NOW);
        assertThat(stored.getUpdatedBy()).isEqualTo(1L);
    }

    @Test
    void updatesPersistInTheSameRowSoTheNextReadSeesThem() {
        service.update(1L, "Otro Restaurante", null, "3001234567", null, "Gracias por su visita");
        var again = service.get();
        assertThat(again.name()).isEqualTo("Otro Restaurante");
        assertThat(again.phone()).isEqualTo("3001234567");
        assertThat(again.receiptFooter()).isEqualTo("Gracias por su visita");
    }

    @Test
    void identityGivesTheCashierReceiptDataAndEveryoneElseOnlyTheNameAndNeverTheEmail() {
        service.update(1L, "La Cava", "Calle 1", "300", "secreto@correo.co", "Gracias");
        var cashier = service.identity(true);
        assertThat(cashier.name()).isEqualTo("La Cava");
        assertThat(cashier.address()).isEqualTo("Calle 1");
        assertThat(cashier.phone()).isEqualTo("300");
        assertThat(cashier.receiptFooter()).isEqualTo("Gracias");
        var kitchen = service.identity(false);
        assertThat(kitchen.name()).isEqualTo("La Cava");
        assertThat(kitchen.address()).isNull();
        assertThat(kitchen.phone()).isNull();
        assertThat(kitchen.receiptFooter()).isNull();
        assertThat(Identity.fields()).doesNotContain("email");
    }

    @Test
    void saveLogoStoresTheDetectedTypeMarksTheProfileAndReplacesAnExistingOne() throws Exception {
        var view = service.saveLogo(1L, png());
        assertThat(view.hasLogo()).isTrue();
        assertThat(view.logoVersion()).isEqualTo(NOW.toEpochMilli());
        ArgumentCaptor<RestaurantLogo> saved = ArgumentCaptor.forClass(RestaurantLogo.class);
        verify(logos).save(saved.capture());
        assertThat(saved.getValue().getContentType()).isEqualTo("image/png");

        RestaurantLogo existing = new RestaurantLogo("image/jpeg", new byte[] { 1 }, NOW.minusSeconds(10));
        when(logos.findById(RestaurantProfile.ID)).thenReturn(Optional.of(existing));
        service.saveLogo(1L, png());
        assertThat(existing.getContentType()).isEqualTo("image/png");
    }

    @Test
    void anInvalidLogoChangesNothing() {
        assertThatThrownBy(() -> service.saveLogo(1L, new byte[] { 'M', 'Z', 0, 0 })).isInstanceOf(BusinessException.class);
        verify(logos, never()).save(any());
        assertThat(stored.getLogoUpdatedAt()).isNull();
    }

    @Test
    void deleteLogoRemovesItAndClearsTheMarker() throws Exception {
        service.saveLogo(1L, png());
        var view = service.deleteLogo(1L);
        verify(logos).deleteById(RestaurantProfile.ID);
        assertThat(view.hasLogo()).isFalse();
        assertThat(view.logoVersion()).isNull();
    }

    @Test
    void readingAMissingLogoIsA404() {
        when(logos.findById(RestaurantProfile.ID)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.logo()).isInstanceOfSatisfying(BusinessException.class,
                e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    /** Reflects the fields of what staff receive, so adding the e-mail there would break this test. */
    private static final class Identity {
        static java.util.List<String> fields() {
            return java.util.Arrays.stream(RestaurantProfileView.Identity.class.getRecordComponents())
                    .map(java.lang.reflect.RecordComponent::getName).toList();
        }
    }
}
