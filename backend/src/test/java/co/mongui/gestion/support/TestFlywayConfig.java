package co.mongui.gestion.support;

import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;

/**
 * Solo en pruebas: deja el esquema de la base de {@code DB_TEST_URL} limpio y migrado al arrancar. Antes de limpiar
 * verifica con {@link TestDatabaseGuard} que la base es exactamente la de {@code DB_TEST_URL}.
 */
@Configuration
@Profile("test")
class TestFlywayConfig {

    @Bean
    FlywayMigrationStrategy cleanMigrateStrategy(Environment environment) {
        return flyway -> {
            // En Spring Boot 4 / Flyway 11, flyway.getConfiguration().getUrl() devuelve null, así que la URL se
            // valida desde el entorno (igual que IntegrationTest.truncateTables()).
            TestDatabaseGuard.requireTestDatabase(environment.getProperty("spring.datasource.url"));
            flyway.clean();
            flyway.migrate();
        };
    }
}
