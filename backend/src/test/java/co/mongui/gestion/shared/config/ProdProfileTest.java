package co.mongui.gestion.shared.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.util.Map;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;

/** El perfil prod toma todo de variables de entorno y no trae valores por defecto para los secretos. */
class ProdProfileTest {

    private static PropertySource<?> prod;

    @BeforeAll
    static void load() throws IOException {
        prod = new YamlPropertySourceLoader().load("prod", new ClassPathResource("application-prod.yml")).getFirst();
    }

    private static String value(String key) {
        Object value = prod.getProperty(key);
        return value == null ? null : value.toString();
    }

    @Test
    @DisplayName("Base y secretos solo por variables de entorno, sin valores por defecto")
    void secretsHaveNoDefaults() {
        assertThat(value("spring.datasource.url")).isEqualTo("${DB_URL}");
        assertThat(value("spring.datasource.username")).isEqualTo("${DB_USER}");
        assertThat(value("spring.datasource.password")).isEqualTo("${DB_PASSWORD}");
        assertThat(value("app.jwt.secret")).isEqualTo("${JWT_SECRET}");
        assertThat(value("app.tables.secret")).isEqualTo("${TABLE_SECRET}");
    }

    @Test
    @DisplayName("Sin TABLE_SECRET el perfil prod no resuelve el placeholder y la app no arranca")
    void missingTableSecretFailsTheStartup() {
        StandardEnvironment env = new StandardEnvironment();
        env.getPropertySources().addFirst(prod);
        assertThatThrownBy(() -> env.getProperty("app.tables.secret"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("TABLE_SECRET");
        env.getPropertySources().addFirst(new MapPropertySource("vars", Map.of("TABLE_SECRET", "t".repeat(32))));
        assertThat(env.getProperty("app.tables.secret")).isEqualTo("t".repeat(32));
    }

    @Test
    @DisplayName("Puerto por variable (8082), solo loopback, Flyway habilitado sin clean y logs a consola")
    void portFlywayAndLogs() {
        assertThat(value("server.port")).isEqualTo("${PORT:8082}");
        assertThat(value("server.address")).isEqualTo("127.0.0.1");
        assertThat(value("spring.flyway.enabled")).isEqualTo("true");
        assertThat(value("spring.flyway.clean-disabled")).isEqualTo("true");
        assertThat(value("logging.level.root")).isEqualTo("INFO");
        assertThat(value("logging.file.name")).isNull();
    }

    @Test
    @DisplayName("El administrador inicial se lee de ADMIN_USERNAME, ADMIN_FULL_NAME y ADMIN_PASSWORD, sin defaults")
    void firstAdministratorComesFromTheEnvironment() {
        assertThat(value("app.first-admin.username")).isEqualTo("${ADMIN_USERNAME:}");
        assertThat(value("app.first-admin.full-name")).isEqualTo("${ADMIN_FULL_NAME:}");
        assertThat(value("app.first-admin.password")).isEqualTo("${ADMIN_PASSWORD:}");
    }

    @Test
    @DisplayName("Sin JWT_SECRET el perfil prod no resuelve el placeholder y la app no arranca")
    void missingSecretFailsTheStartup() {
        StandardEnvironment env = new StandardEnvironment();
        env.getPropertySources().addFirst(prod);
        assertThatThrownBy(() -> env.getProperty("app.jwt.secret"))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("JWT_SECRET");
        env.getPropertySources().addFirst(new MapPropertySource("vars", Map.of("JWT_SECRET", "x".repeat(32))));
        assertThat(env.getProperty("app.jwt.secret")).isEqualTo("x".repeat(32));
    }

    @Test
    @DisplayName("El perfil prod no contiene valores literales de secretos")
    void noLiteralSecrets() {
        for (String key : new String[] { "spring.datasource.password", "app.jwt.secret", "app.tables.secret",
                "app.first-admin.password" }) {
            assertThat(value(key)).startsWith("${");
        }
    }
}
