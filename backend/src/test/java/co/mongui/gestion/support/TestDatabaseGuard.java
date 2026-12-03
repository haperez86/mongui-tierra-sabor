package co.mongui.gestion.support;

/**
 * Barrera de seguridad de las pruebas de integración: solo se limpia o vacía la base cuya URL viene de la variable de
 * entorno {@code DB_TEST_URL}, y su nombre debe terminar en {@code _test}. Cualquier otra URL (por ejemplo la de la
 * base de desarrollo) aborta antes de tocar datos.
 */
final class TestDatabaseGuard {

    static final String ENV = "DB_TEST_URL";

    private TestDatabaseGuard() {
    }

    static void requireTestDatabase(String datasourceUrl) {
        requireTestDatabase(datasourceUrl, System.getenv(ENV));
    }

    static void requireTestDatabase(String datasourceUrl, String envUrl) {
        if (envUrl == null || envUrl.isBlank()) {
            throw new IllegalStateException(ENV + " no está definida: las pruebas de integración no pueden limpiar "
                    + "ninguna base de datos.");
        }
        if (!envUrl.equals(datasourceUrl)) {
            throw new IllegalStateException("La base configurada no coincide con " + ENV
                    + "; se aborta antes de limpiar datos.");
        }
        if (!databaseName(envUrl).endsWith("_test")) {
            throw new IllegalStateException("El nombre de la base de " + ENV + " debe terminar en _test; se aborta "
                    + "antes de limpiar datos.");
        }
    }

    static String databaseName(String jdbcUrl) {
        String withoutQuery = jdbcUrl.contains("?") ? jdbcUrl.substring(0, jdbcUrl.indexOf('?')) : jdbcUrl;
        return withoutQuery.substring(withoutQuery.lastIndexOf('/') + 1);
    }
}
