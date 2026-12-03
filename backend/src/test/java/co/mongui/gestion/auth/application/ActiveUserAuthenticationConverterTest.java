package co.mongui.gestion.auth.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;

import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** El rol sale de la base en cada petición, nunca del token; un usuario inexistente o inactivo da 401. */
class ActiveUserAuthenticationConverterTest {

    private final AppUserRepository users = mock(AppUserRepository.class);
    private final ActiveUserAuthenticationConverter converter = new ActiveUserAuthenticationConverter(users);

    private static Jwt jwt(String subject, Map<String, Object> extraClaims) {
        Jwt.Builder builder = Jwt.withTokenValue("t").header("alg", "HS256").issuedAt(Instant.EPOCH)
                .expiresAt(Instant.EPOCH.plusSeconds(60)).claims(c -> c.putAll(extraClaims));
        if (subject != null) {
            builder.subject(subject);
        }
        return builder.build();
    }

    private static String authority(org.springframework.security.core.Authentication auth) {
        return auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).findFirst().orElseThrow();
    }

    @Test
    @DisplayName("El rol viene de la base: un claim de rol falso en el token se ignora")
    void roleComesFromDatabaseNotFromToken() {
        AppUser laura = new AppUser("laura", "Laura", "hash", Role.WAITER, Instant.EPOCH);
        when(users.findById(5L)).thenReturn(Optional.of(laura));

        var auth = converter.convert(jwt("5", Map.of("role", "ADMIN", "roles", "ROLE_ADMIN")));

        assertThat(authority(auth)).isEqualTo("ROLE_WAITER");
        assertThat(auth.getAuthorities()).hasSize(1);
    }

    @Test
    @DisplayName("Si el administrador cambia el rol, la siguiente petición con el mismo token ya usa el nuevo rol")
    void roleChangeAppliesOnNextRequest() {
        AppUser user = new AppUser("camila", "Camila", "hash", Role.CASHIER, Instant.EPOCH);
        when(users.findById(6L)).thenReturn(Optional.of(user));
        Jwt token = jwt("6", Map.of());

        assertThat(authority(converter.convert(token))).isEqualTo("ROLE_CASHIER");

        AppUser promoted = new AppUser("camila", "Camila", "hash", Role.ADMIN, Instant.EPOCH);
        when(users.findById(6L)).thenReturn(Optional.of(promoted));

        assertThat(authority(converter.convert(token))).isEqualTo("ROLE_ADMIN");
    }

    @Test
    @DisplayName("Usuario inactivo, inexistente o con sujeto inválido → InvalidBearerTokenException (401)")
    void inactiveMissingOrMalformedSubjectIsRejected() {
        AppUser inactive = new AppUser("laura", "Laura", "hash", Role.WAITER, Instant.EPOCH);
        inactive.setActive(false);
        when(users.findById(5L)).thenReturn(Optional.of(inactive));
        when(users.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> converter.convert(jwt("5", Map.of()))).isInstanceOf(InvalidBearerTokenException.class);
        assertThatThrownBy(() -> converter.convert(jwt("9", Map.of()))).isInstanceOf(InvalidBearerTokenException.class);
        assertThatThrownBy(() -> converter.convert(jwt("no-numerico", Map.of())))
                .isInstanceOf(InvalidBearerTokenException.class);
        assertThatThrownBy(() -> converter.convert(jwt(null, Map.of()))).isInstanceOf(InvalidBearerTokenException.class);
    }
}
