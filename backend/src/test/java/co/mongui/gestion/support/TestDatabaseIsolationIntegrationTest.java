package co.mongui.gestion.support;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Prueba de que las pruebas de integración operan solo sobre la base de pruebas (nombre terminado en _test). */
class TestDatabaseIsolationIntegrationTest extends IntegrationTest {

    @Test
    @DisplayName("La base conectada en las pruebas de integración termina en _test")
    void connectedDatabaseIsATestDatabase() {
        String database = jdbcTemplate.queryForObject("SELECT current_database()", String.class);

        assertThat(database).endsWith("_test");
    }
}
