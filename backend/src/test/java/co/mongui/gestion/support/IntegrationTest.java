package co.mongui.gestion.support;

import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import co.mongui.gestion.auth.application.LoginAttemptService;

/**
 * Base de las pruebas de integración: contexto completo contra la base PostgreSQL indicada SOLO por la variable de
 * entorno {@code DB_TEST_URL} (más {@code DB_TEST_USER} y {@code DB_TEST_PASSWORD}; {@code DB_USER} y {@code DB_PASSWORD} son de desarrollo). Sin {@code DB_TEST_URL} las pruebas se
 * omiten, no fallan. Antes de cada prueba se vacían las tablas de esa base ({@link TestDatabaseGuard} garantiza que
 * es la de {@code DB_TEST_URL}).
 */
@EnabledIfEnvironmentVariable(named = "DB_TEST_URL", matches = ".+")
@ExtendWith(RequiresTestDatabase.class)
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class IntegrationTest {

    @Autowired
    protected MockMvc mockMvc;

    @Autowired
    protected JdbcTemplate jdbcTemplate;

    @Autowired
    private LoginAttemptService loginAttempts;

    @Autowired
    protected MutableTestClock clock;

    @Autowired
    private Environment environment;

    /** Cada prueba arranca con el reloj del sistema; la que necesite una fecha fija llama a {@code clock.fixAt}. */
    @BeforeEach
    void resetClock() {
        clock.useSystemClock();
    }

    /** Los intentos de login viven en memoria del contexto compartido: se limpian entre pruebas. */
    @BeforeEach
    void clearLoginAttempts() {
        loginAttempts.clear();
    }

    @BeforeEach
    void truncateTables() {
        TestDatabaseGuard.requireTestDatabase(environment.getProperty("spring.datasource.url"));
        List<String> tables = jdbcTemplate.queryForList("""
                SELECT quote_ident(tablename) FROM pg_tables
                WHERE schemaname = current_schema() AND tablename <> 'flyway_schema_history'
                """, String.class);
        if (!tables.isEmpty()) {
            jdbcTemplate.execute("TRUNCATE TABLE " + String.join(", ", tables) + " RESTART IDENTITY CASCADE");
        }
    }
}
