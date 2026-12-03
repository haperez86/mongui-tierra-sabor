package co.mongui.gestion.support;

import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/**
 * Solo en pruebas: deja el esquema de la base de {@code DB_TEST_URL} limpio y migrado al arrancar. Antes de limpiar
 * verifica con {@link TestDatabaseGuard} que la base es exactamente la de {@code DB_TEST_URL}.
 */
@Configuration
@Profile("test")
class TestFlywayConfig {

    @Bean
    FlywayMigrationStrategy cleanMigrateStrategy() {
        return flyway -> {
            TestDatabaseGuard.requireTestDatabase(flyway.getConfiguration().getUrl());
            flyway.clean();
            flyway.migrate();
        };
    }
}
