package co.mongui.gestion.tables.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.Base64;
import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Derivación del token del QR y del PIN, y validación del secreto, sin base de datos. */
class TableSecretsTest {

    static final String SECRET = "unit-test-secret-for-mongui-tables-0123456789";

    private final TableSecrets secrets = new TableSecrets(new TableProperties(SECRET, null, null, null));

    @Test
    @DisplayName("S6 TABLE_SECRET es obligatorio: nulo, vacío o de menos de 32 bytes → el arranque falla")
    void secretIsRequired() {
        assertThatThrownBy(() -> new TableProperties(null, null, null, null))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("TABLE_SECRET");
        assertThatThrownBy(() -> new TableProperties("", null, null, null))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new TableProperties("x".repeat(31), null, null, null))
                .isInstanceOf(IllegalStateException.class);
        TableProperties ok = new TableProperties("x".repeat(32), null, null, null);
        assertThat(ok.passTtl()).isEqualTo(Duration.ofHours(4));
        assertThat(ok.pinMaxFailures()).isEqualTo(5);
        assertThat(ok.pinLockout()).isEqualTo(Duration.ofMinutes(15));
    }

    @Test
    @DisplayName("S5 el token del QR es determinista, de 128 bits, y cambia con la versión y con la mesa")
    void qrToken() {
        String token = secrets.qrToken(7, 1);

        assertThat(token).isEqualTo(secrets.qrToken(7, 1)).matches("[A-Za-z0-9_-]{22}");
        assertThat(Base64.getUrlDecoder().decode(token)).hasSize(16);
        assertThat(secrets.qrToken(7, 2)).isNotEqualTo(token);
        assertThat(secrets.qrToken(8, 1)).isNotEqualTo(token);
    }

    @Test
    @DisplayName("S5 otro secreto produce otros tokens y otros PIN (nada sirve entre instalaciones)")
    void differentSecretDifferentValues() {
        TableSecrets other = new TableSecrets(new TableProperties("another-secret-for-mongui-tables-9876543210",
                null, null, null));

        assertThat(other.qrToken(7, 1)).isNotEqualTo(secrets.qrToken(7, 1));
        assertThat(other.signPass("1.2.3")).isNotEqualTo(secrets.signPass("1.2.3"));
    }

    @Test
    @DisplayName("S7 el PIN tiene 4 dígitos entre 1000 y 9999, es determinista y cambia con su versión")
    void pin() {
        Set<String> seen = new HashSet<>();
        for (int version = 1; version <= 200; version++) {
            String pin = secrets.pin(3, version);
            assertThat(pin).matches("[1-9][0-9]{3}");
            assertThat(pin).isEqualTo(secrets.pin(3, version));
            seen.add(pin);
        }
        // No es constante: 200 versiones dan muchos PIN distintos.
        assertThat(seen.size()).isGreaterThan(150);
        assertThat(secrets.pin(3, 1)).isNotEqualTo(secrets.pin(3, 2));
    }

    @Test
    @DisplayName("S5 el prefijo separa usos: la firma de un pase nunca coincide con un token de QR")
    void domainSeparation() {
        assertThat(secrets.signPass("7.1")).isNotEqualTo(secrets.qrToken(7, 1));
    }

    @Test
    @DisplayName("la comparación en tiempo constante acepta iguales y rechaza distintos y nulos")
    void constantTimeMatch() {
        assertThat(TableSecrets.matches("abc", "abc")).isTrue();
        assertThat(TableSecrets.matches("abc", "abd")).isFalse();
        assertThat(TableSecrets.matches("abc", "abcd")).isFalse();
        assertThat(TableSecrets.matches(null, "abc")).isFalse();
        assertThat(TableSecrets.matches("abc", null)).isFalse();
    }
}
