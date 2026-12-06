package co.mongui.gestion.users.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** Reglas de usuario sin base de datos: longitudes, perfiles, autodesactivación y último administrador. */
class UserServiceTest {

    private final AppUserRepository repository = mock(AppUserRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private UserService service;

    @BeforeEach
    void setUp() {
        service = new UserService(repository, encoder,
                Clock.fixed(Instant.parse("2026-12-01T12:00:00Z"), ZoneOffset.UTC));
        when(encoder.encode(any())).thenReturn("hash");
        when(repository.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    @DisplayName("El usuario admite de 3 a 30 caracteres: 3 y 30 valen, 2 y 31 dan 422")
    void usernameLengthBounds() {
        assertThatCode(() -> service.create("abc", "Nombre", "clave1234", Role.WAITER)).doesNotThrowAnyException();
        assertThatCode(() -> service.create("a".repeat(30), "Nombre", "clave1234", Role.WAITER))
                .doesNotThrowAnyException();

        for (String invalid : new String[] { "ab", "a".repeat(31), "con espacio", "ñandú" }) {
            assertThatThrownBy(() -> service.create(invalid, "Nombre", "clave1234", Role.WAITER))
                    .isInstanceOfSatisfying(BusinessException.class,
                            e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT));
        }
    }

    @Test
    @DisplayName("El nombre completo admite hasta 80 caracteres: 80 vale, 81 y vacío dan 422")
    void fullNameLengthBounds() {
        assertThatCode(() -> service.create("nuevo", "n".repeat(80), "clave1234", Role.WAITER))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> service.create("otro", "n".repeat(81), "clave1234", Role.WAITER))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.create("otro", "  ", "clave1234", Role.WAITER))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Los cuatro perfiles se pueden asignar al crear un usuario")
    void allFourRolesAreAssignable() {
        for (Role role : Role.values()) {
            assertThatCode(() -> service.create("user." + role.name().toLowerCase(), "Nombre", "clave1234", role))
                    .doesNotThrowAnyException();
        }
        assertThat(Role.values()).containsExactlyInAnyOrder(Role.ADMIN, Role.CASHIER, Role.WAITER, Role.KITCHEN);
    }

    @Test
    @DisplayName("Un administrador no puede desactivarse a sí mismo: 409 y no toca la base")
    void adminCannotDeactivateSelf() {
        assertThatThrownBy(() -> service.setActive(7L, false, 7L)).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(e.getMessage()).isEqualTo(UserService.SELF_DEACTIVATION);
        });
        verify(repository, never()).lockActiveAdmins();
        verify(repository, never()).findById(any());
    }

    @Test
    @DisplayName("Activar a uno mismo no es una desactivación y no se rechaza")
    void selfActivationIsAllowed() {
        AppUser admin = new AppUser("admin", "Administrador", "hash", Role.ADMIN, Instant.EPOCH);
        when(repository.lockActiveAdmins()).thenReturn(List.of(admin));
        when(repository.findById(7L)).thenReturn(Optional.of(admin));

        assertThat(service.setActive(7L, true, 7L).isActive()).isTrue();
    }

    @Test
    @DisplayName("Desactivar al último administrador activo desde otra cuenta da 409")
    void lastActiveAdminIsProtected() {
        AppUser admin = new AppUser("admin", "Administrador", "hash", Role.ADMIN, Instant.EPOCH);
        when(repository.lockActiveAdmins()).thenReturn(List.of(admin));
        when(repository.findById(7L)).thenReturn(Optional.of(admin));

        assertThatThrownBy(() -> service.setActive(7L, false, 99L)).isInstanceOfSatisfying(BusinessException.class,
                e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getMessage()).isEqualTo(UserService.LAST_ADMIN);
                });
        assertThat(admin.isActive()).isTrue();
    }

    @Test
    @DisplayName("Con dos administradores activos, uno sí puede desactivar al otro")
    void anotherAdminCanDeactivateWhenTwoAreActive() {
        AppUser first = new AppUser("admin", "Administrador", "hash", Role.ADMIN, Instant.EPOCH);
        AppUser second = new AppUser("admin2", "Segundo", "hash", Role.ADMIN, Instant.EPOCH);
        when(repository.lockActiveAdmins()).thenReturn(List.of(first, second));
        when(repository.findById(8L)).thenReturn(Optional.of(second));

        assertThat(service.setActive(8L, false, 7L).isActive()).isFalse();
    }
}
