package co.mongui.gestion.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** La limpieza de datos de las pruebas solo puede apuntar a la base de DB_TEST_URL cuyo nombre acaba en _test. */
class TestDatabaseGuardTest {

    private static final String TEST_URL = "jdbc:postgresql://localhost:5432/mongui_test";

    @Test
    @DisplayName("Acepta la URL idéntica a DB_TEST_URL con base *_test")
    void acceptsMatchingTestDatabase() {
        assertThatCode(() -> TestDatabaseGuard.requireTestDatabase(TEST_URL, TEST_URL)).doesNotThrowAnyException();
        assertThatCode(() -> TestDatabaseGuard.requireTestDatabase(TEST_URL + "?sslmode=disable",
                TEST_URL + "?sslmode=disable")).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Rechaza una URL distinta de DB_TEST_URL (p. ej. la base de desarrollo)")
    void rejectsOtherDatabase() {
        assertThatThrownBy(() -> TestDatabaseGuard.requireTestDatabase("jdbc:postgresql://localhost:5432/mongui",
                TEST_URL)).isInstanceOf(IllegalStateException.class).hasMessageContaining("DB_TEST_URL");
    }

    @Test
    @DisplayName("Rechaza si DB_TEST_URL no está definida o su base no termina en _test")
    void rejectsMissingOrNonTestName() {
        assertThatThrownBy(() -> TestDatabaseGuard.requireTestDatabase(TEST_URL, null))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> TestDatabaseGuard.requireTestDatabase(TEST_URL, " "))
                .isInstanceOf(IllegalStateException.class);
        String dev = "jdbc:postgresql://localhost:5432/mongui";
        assertThatThrownBy(() -> TestDatabaseGuard.requireTestDatabase(dev, dev))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("_test");
    }

    @Test
    @DisplayName("P6 rechaza nombres que solo parecen terminar en _test, URL nula y otro host con la misma base")
    void rejectsTrickyUrls() {
        String[] urls = {
                "jdbc:postgresql://localhost:5432/mongui_TEST",
                "jdbc:postgresql://localhost:5432/mongui_test/",
                "jdbc:postgresql://localhost:5432/mongui?x=/a_test" };
        for (String url : urls) {
            assertThatThrownBy(() -> TestDatabaseGuard.requireTestDatabase(url, url))
                    .as(url).isInstanceOf(IllegalStateException.class);
        }
        assertThatThrownBy(() -> TestDatabaseGuard.requireTestDatabase(null, TEST_URL))
                .isInstanceOf(IllegalStateException.class);
        // Se compara la URL completa: otro host con el mismo nombre de base no pasa.
        assertThatThrownBy(() -> TestDatabaseGuard.requireTestDatabase(
                "jdbc:postgresql://produccion.example:5432/mongui_test", TEST_URL))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("DB_TEST_URL");
    }

    @Test
    @DisplayName("Extrae el nombre de la base ignorando parámetros")
    void parsesDatabaseName() {
        assertThat(TestDatabaseGuard.databaseName(TEST_URL + "?sslmode=disable")).isEqualTo("mongui_test");
    }
}
