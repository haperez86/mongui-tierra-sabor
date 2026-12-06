package co.mongui.gestion.auth.application;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** Usuario inexistente y usuario bloqueado cuestan lo mismo que una clave errada: siempre una comparación. */
class AuthServiceTimingTest {

    private final AppUserRepository users = mock(AppUserRepository.class);
    private final TokenService tokens = mock(TokenService.class);
    private final PasswordEncoder encoder = spy(new BCryptPasswordEncoder(4));
    private final LoginAttemptService attempts = new LoginAttemptService(
            Clock.fixed(Instant.parse("2026-12-01T12:00:00Z"), ZoneOffset.UTC), 5, Duration.ofMinutes(15));
    private final AuthService service = new AuthService(users, encoder, tokens, attempts);

    @Test
    @DisplayName("P4 usuario desconocido: una sola llamada a matches (contra el hash de relleno) y 401")
    void unknownUserComparesOnce() {
        when(users.findByUsername("nadie")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.login("nadie", "cualquiera123"))
                .isInstanceOf(BusinessException.class).hasMessage(AuthService.INVALID_CREDENTIALS);

        verify(encoder, times(1)).matches(eq("cualquiera123"), any());
    }

    @Test
    @DisplayName("P4 usuario bloqueado: tras 5 fallos, el intento 6 también llama exactamente una vez a matches")
    void lockedUserComparesOnce() {
        AppUser laura = new AppUser("laura", "Laura", encoder.encode("laura123"), Role.WAITER, Instant.EPOCH);
        when(users.findByUsername("laura")).thenReturn(Optional.of(laura));
        for (int i = 0; i < 5; i++) {
            assertThatThrownBy(() -> service.login("laura", "mala-clave")).isInstanceOf(BusinessException.class);
        }
        org.mockito.Mockito.clearInvocations(encoder);

        assertThatThrownBy(() -> service.login("laura", "laura123"))
                .isInstanceOf(BusinessException.class).hasMessage(AuthService.INVALID_CREDENTIALS);

        verify(encoder, times(1)).matches(any(), any());
    }
}
