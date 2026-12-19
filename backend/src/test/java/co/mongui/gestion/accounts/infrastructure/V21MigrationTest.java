package co.mongui.gestion.accounts.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;

/**
 * V21 (liberar mesa) y su script de reversión sobre el esquema real de V1 a V9, en un esquema aislado de la base de
 * pruebas. Prueba JDBC pura, como {@link V9MigrationTest}: no levanta Spring ni toca {@code public}; solo crea y borra
 * el esquema {@value #SCHEMA}.
 */
@EnabledIfEnvironmentVariable(named = "DB_TEST_URL", matches = ".+")
class V21MigrationTest {

    private static final String SCHEMA = "mig_v21_test";
    private static final List<String> BASE = List.of("V1__create_app_user.sql", "V2__create_idempotency_key.sql",
            "V3__create_category.sql", "V4__create_product.sql", "V5__create_dining_table.sql",
            "V6__create_inventory.sql", "V7__inventory_master_catalog.sql", "V8__inventory_units_recipes.sql",
            "V9__accounts_commands_kitchen.sql");

    private static String requireTestDatabaseUrl() {
        String url = System.getenv("DB_TEST_URL");
        String withoutQuery = url.contains("?") ? url.substring(0, url.indexOf('?')) : url;
        String database = withoutQuery.substring(withoutQuery.lastIndexOf('/') + 1);
        if (!database.endsWith("_test")) {
            throw new IllegalStateException("El nombre de la base de DB_TEST_URL debe terminar en _test; se aborta.");
        }
        return url;
    }

    private static String script(String file) throws Exception {
        return new ClassPathResource("db/migration/" + file).getContentAsString(StandardCharsets.UTF_8);
    }

    private static String rollback() throws Exception {
        return Files.readString(Path.of("..", "deploy", "rollback", "V21__table_release_rollback.sql"), StandardCharsets.UTF_8);
    }

    private static String scalar(Statement st, String sql) throws SQLException {
        try (ResultSet rs = st.executeQuery(sql)) {
            rs.next();
            return rs.getString(1);
        }
    }

    private static void rejects(Statement st, String sql, String text) {
        assertThatThrownBy(() -> st.execute(sql)).isInstanceOf(SQLException.class).hasMessageContaining(text);
    }

    private interface Body {
        void run(Statement st) throws Exception;
    }

    private static void inSchema(Body body) throws Exception {
        try (Connection connection = DriverManager.getConnection(requireTestDatabaseUrl(),
                System.getenv("DB_TEST_USER"), System.getenv("DB_TEST_PASSWORD"));
                Statement st = connection.createStatement()) {
            st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            st.execute("CREATE SCHEMA " + SCHEMA);
            try {
                st.execute("SET search_path TO " + SCHEMA);
                for (String file : BASE) {
                    st.execute(script(file));
                }
                st.execute("INSERT INTO app_user (username, full_name, password_hash, role, created_at) VALUES "
                        + "('mesero1', 'Mesero Uno', 'x', 'WAITER', now()), ('admin', 'Admin', 'x', 'ADMIN', now())");
                st.execute("INSERT INTO dining_table (number, capacity, created_at) VALUES (1, 4, now()), (2, 4, now())");
                st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 1, 'OPEN', now())");
                st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at, closed_at) "
                        + "VALUES (2, 1, 'CLOSED', now(), now())");
                body.run(st);
            } finally {
                st.execute("SET search_path TO public");
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            }
        }
    }

    @Test
    @DisplayName("V21 admite CANCELLED solo con closed_at, libera la mesa en el índice único y crea la auditoría")
    void v21AddsCancelledAndTheAudit() throws Exception {
        inSchema(st -> {
            st.execute(script("V21__table_release.sql"));

            assertThat(scalar(st, "SELECT count(*) FROM account")).isEqualTo("2");
            rejects(st, "UPDATE account SET status = 'CANCELLED' WHERE id = 1", "ck_account_closed_at");
            rejects(st, "UPDATE account SET status = 'OPEN', closed_at = now() WHERE id = 1", "ck_account_closed_at");
            rejects(st, "UPDATE account SET status = 'VOID' WHERE id = 1", "ck_account_status");
            st.execute("UPDATE account SET status = 'CANCELLED', closed_at = now() WHERE id = 1");
            // La cuenta cancelada deja la mesa libre; una sola viva por mesa sigue valiendo.
            st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 1, 'OPEN', now())");
            rejects(st, "INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 1, 'OPEN', now())",
                    "uq_account_table_not_closed");

            st.execute("INSERT INTO table_release_audit (table_id, account_id, ticket_number, previous_waiter_id, "
                    + "released_by, released_at, reason, forced, cancelled_items, delivered_unpaid_items, "
                    + "delivered_unpaid_total) VALUES (1, 1, 1, 1, 2, now(), 'motivo', true, 1, 1, 4000)");
            rejects(st, "INSERT INTO table_release_audit (table_id, account_id, ticket_number, previous_waiter_id, "
                    + "released_by, released_at, forced, cancelled_items, delivered_unpaid_items, delivered_unpaid_total) "
                    + "VALUES (1, 1, 1, 1, 2, now(), false, 0, 0, 0)", "uq_release_audit_account");
            rejects(st, "INSERT INTO table_release_audit (table_id, account_id, ticket_number, previous_waiter_id, "
                    + "released_by, released_at, forced, cancelled_items, delivered_unpaid_items, delivered_unpaid_total) "
                    + "VALUES (2, 2, 2, 1, 2, now(), true, 0, 0, 0)", "ck_release_audit_forced_reason");
        });
    }

    @Test
    @DisplayName("V21 se detiene sin cambiar nada si una cuenta existente viola las reglas de estado")
    void v21AbortsOnViolatingData() throws Exception {
        inSchema(st -> {
            st.execute("ALTER TABLE account DROP CONSTRAINT ck_account_status");
            st.execute("UPDATE account SET status = 'VOID' WHERE id = 1");

            rejects(st, script("V21__table_release.sql"), "V21 abortada");

            assertThat(scalar(st, "SELECT count(*) FROM pg_tables WHERE schemaname = '" + SCHEMA
                    + "' AND tablename = 'table_release_audit'")).isEqualTo("0");
            assertThat(scalar(st, "SELECT count(*) FROM pg_constraint WHERE conname = 'ck_account_closed_at' "
                    + "AND pg_get_constraintdef(oid) NOT LIKE '%CANCELLED%'")).isEqualTo("1");
        });
    }

    @Test
    @DisplayName("el script de reversión devuelve el esquema anterior, conserva las cuentas y la auditoría")
    void rollbackRestoresTheOldSchema() throws Exception {
        inSchema(st -> {
            st.execute(script("V21__table_release.sql"));
            st.execute("CREATE TABLE flyway_schema_history (version varchar(50))");
            st.execute("INSERT INTO flyway_schema_history VALUES ('20'), ('21')");
            st.execute("UPDATE account SET status = 'CANCELLED', closed_at = now() WHERE id = 1");
            st.execute("INSERT INTO table_release_audit (table_id, account_id, ticket_number, previous_waiter_id, "
                    + "released_by, released_at, forced, cancelled_items, delivered_unpaid_items, delivered_unpaid_total) "
                    + "VALUES (1, 1, 1, 1, 2, now(), false, 0, 0, 0)");

            st.execute(rollback());

            assertThat(scalar(st, "SELECT count(*) FROM account")).isEqualTo("2");
            assertThat(scalar(st, "SELECT count(*) FROM account WHERE status = 'CLOSED'")).isEqualTo("2");
            rejects(st, "UPDATE account SET status = 'CANCELLED', closed_at = NULL WHERE id = 1", "ck_account_status");
            rejects(st, "INSERT INTO account (table_id, waiter_id, status, opened_at, closed_at) "
                    + "VALUES (1, 1, 'OPEN', now(), now())", "ck_account_closed_at");
            assertThat(scalar(st, "SELECT count(*) FROM table_release_audit_rolled_back")).isEqualTo("1");
            assertThat(scalar(st, "SELECT string_agg(version, ',') FROM flyway_schema_history")).isEqualTo("20");
            // La mesa 1 quedó cerrada, no ocupada: se puede abrir una cuenta nueva.
            st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 1, 'OPEN', now())");
        });
    }
}
