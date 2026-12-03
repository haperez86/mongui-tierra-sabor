package co.mongui.gestion.users.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** Duplicados normalizados y límites de longitud, sin base de datos. */
class UserServiceRulesTest {

    private final AppUserRepository repository = mock(AppUserRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private UserService service;

    @BeforeEach
    void setUp() {
        service = new UserService(repository, encoder, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC));
        when(encoder.encode(any())).thenReturn("hash");
    }

    @Test
    @DisplayName("P3 'ANA ' se normaliza a 'ana'; si ya existe → 409 DUPLICATE y no se guarda")
    void duplicateAfterNormalization() {
        when(repository.existsByUsername("ana")).thenReturn(true);

        assertThatThrownBy(() -> service.create("ANA ", "Ana Pérez", "clave1234", Role.WAITER))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getMessage()).isEqualTo(UserService.DUPLICATE);
                });
        verify(repository).existsByUsername("ana");
        verify(repository, never()).save(any(AppUser.class));
    }

    @Test
    @DisplayName("P3 ' Ab ' (2 caracteres tras recortar), 31 caracteres y nombre de 81 caracteres se rechazan sin guardar")
    void lengthLimitsAreEnforced() {
        assertThatThrownBy(() -> service.create(" Ab ", "Nombre", "clave1234", Role.WAITER))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.create("a".repeat(31), "Nombre", "clave1234", Role.WAITER))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.create("valido", "n".repeat(81), "clave1234", Role.WAITER))
                .isInstanceOf(BusinessException.class);
        verify(repository, never()).save(any(AppUser.class));
    }
}
