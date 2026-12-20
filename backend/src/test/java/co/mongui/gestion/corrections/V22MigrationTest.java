package co.mongui.gestion.corrections;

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
 * V22 (correcciones del administrador) y su script de reversión sobre el esquema real de V1 a V21, en un esquema aislado
 * de la base de pruebas. JDBC puro, como {@code V21MigrationTest}: no toca {@code public}, solo crea y borra el esquema
 * {@value #SCHEMA}.
 */
@EnabledIfEnvironmentVariable(named = "DB_TEST_URL", matches = ".+")
class V22MigrationTest {

    private static final String SCHEMA = "mig_v22_test";
    private static final List<String> BASE = List.of("V1__create_app_user.sql", "V2__create_idempotency_key.sql",
            "V3__create_category.sql", "V4__create_product.sql", "V5__create_dining_table.sql",
            "V6__create_inventory.sql", "V7__inventory_master_catalog.sql", "V8__inventory_units_recipes.sql",
            "V9__accounts_commands_kitchen.sql", "V10__payments.sql", "V11__cash.sql", "V12__sale_movements.sql",
            "V13__payment_line_reference.sql", "V14__payment_line_cash_received.sql", "V15__restaurant_profile.sql",
            "V16__suppliers_purchases.sql", "V17__widen_inventory_movement_type.sql", "V18__cash_method_report.sql",
            "V19__decimal_inventory_quantities.sql", "V20__product_options.sql", "V21__table_release.sql");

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
        return Files.readString(Path.of("..", "deploy", "rollback", "V22__admin_corrections_rollback.sql"),
                StandardCharsets.UTF_8);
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
                st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at, closed_at) "
                        + "VALUES (1, 1, 'CLOSED', now(), now())");
                st.execute("INSERT INTO cash_session (status, opening_amount, opened_by, opened_at) VALUES ('OPEN', 0, 2, now())");
                st.execute("INSERT INTO payment (account_id, total, idempotency_key, cashier_id, paid_at, cash_session_id) "
                        + "VALUES (1, 1000, 'k1', 2, now(), 1)");
                body.run(st);
            } finally {
                st.execute("ROLLBACK"); // por si un script con BEGIN dejó la sesión abortada; sin esto el esquema quedaría sin borrar
                st.execute("SET search_path TO public");
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            }
        }
    }

    @Test
    @DisplayName("V22 admite VOIDED en cuenta, pago y caja con sus marcas, y deja la mesa libre en el índice único")
    void v22AddsVoidedStates() throws Exception {
        inSchema(st -> {
            st.execute(script("V22__admin_corrections.sql"));
            assertThat(scalar(st, "SELECT status FROM payment")).isEqualTo("ACTIVE");
            assertThat(scalar(st, "SELECT version FROM cash_session")).isEqualTo("0");

            st.execute("UPDATE account SET status = 'VOIDED' WHERE id = 1");
            rejects(st, "UPDATE account SET status = 'VOIDED', closed_at = NULL WHERE id = 1", "ck_account_closed_at");
            st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 1, 'OPEN', now())");

            rejects(st, "UPDATE payment SET status = 'VOIDED'", "ck_payment_voided_marks");
            st.execute("UPDATE payment SET status = 'VOIDED', voided_at = now(), voided_by = 2");

            rejects(st, "UPDATE cash_session SET status = 'VOIDED'", "ck_cash_session_closed");
            st.execute("UPDATE cash_session SET status = 'VOIDED', voided_at = now(), voided_by = 2");
            // Una caja anulada no cuenta como abierta: se puede abrir otra.
            st.execute("INSERT INTO cash_session (status, opening_amount, opened_by, opened_at) VALUES ('OPEN', 0, 2, now())");

            st.execute("INSERT INTO correction_audit (kind, actor_id, created_at, entity_type, entity_id, reason, before_state) "
                    + "VALUES ('ACCOUNT_VOIDED', 2, now(), 'ACCOUNT', 1, 'Práctica', '{\"a\":1}')");
            rejects(st, "INSERT INTO correction_audit (kind, actor_id, created_at, entity_type, reason) "
                    + "VALUES ('OTHER', 2, now(), 'X', 'y')", "ck_correction_audit_kind");
            rejects(st, "INSERT INTO correction_audit (kind, actor_id, created_at, entity_type, reason) "
                    + "VALUES ('DATA_RESET', 2, now(), 'X', '  ')", "ck_correction_audit_reason");
        });
    }

    @Test
    @DisplayName("V22 se detiene sin cambiar nada si una cuenta existente viola las reglas de estado")
    void v22AbortsOnViolatingData() throws Exception {
        inSchema(st -> {
            st.execute("ALTER TABLE account DROP CONSTRAINT ck_account_closed_at");
            st.execute("UPDATE account SET closed_at = NULL");
            rejects(st, script("V22__admin_corrections.sql"), "V22 abortada");
        });
    }

    @Test
    @DisplayName("la reversión se niega si hay datos anulados y no cambia nada")
    void rollbackRefusesWithVoidedData() throws Exception {
        inSchema(st -> {
            st.execute(script("V22__admin_corrections.sql"));
            st.execute("CREATE TABLE flyway_schema_history (version varchar(50))");
            st.execute("INSERT INTO flyway_schema_history VALUES ('21'), ('22')");
            st.execute("UPDATE payment SET status = 'VOIDED', voided_at = now(), voided_by = 2");
            st.execute("UPDATE account SET status = 'VOIDED'");

            rejects(st, rollback(), "Reversa abortada");
            // El script abre su propia transacción (BEGIN): tras el RAISE la sesión queda abortada hasta el ROLLBACK.
            st.execute("ROLLBACK");

            assertThat(scalar(st, "SELECT count(*) FROM information_schema.columns WHERE table_schema = '" + SCHEMA
                    + "' AND table_name = 'payment' AND column_name = 'status'")).isEqualTo("1");
            assertThat(scalar(st, "SELECT string_agg(version, ',' ORDER BY version) FROM flyway_schema_history"))
                    .isEqualTo("21,22");
        });
    }

    @Test
    @DisplayName("la reversión sin datos anulados devuelve el esquema anterior y conserva la auditoría renombrada")
    void rollbackRestoresTheOldSchema() throws Exception {
        inSchema(st -> {
            st.execute(script("V22__admin_corrections.sql"));
            st.execute("CREATE TABLE flyway_schema_history (version varchar(50))");
            st.execute("INSERT INTO flyway_schema_history VALUES ('21'), ('22')");
            st.execute("INSERT INTO correction_audit (kind, actor_id, created_at, entity_type, reason) "
                    + "VALUES ('DATA_RESET', 2, now(), 'DATABASE', 'Limpio')");

            st.execute(rollback());

            assertThat(scalar(st, "SELECT count(*) FROM information_schema.columns WHERE table_schema = '" + SCHEMA
                    + "' AND ((table_name = 'payment' AND column_name IN ('status', 'voided_at', 'voided_by'))"
                    + " OR (table_name = 'cash_session' AND column_name IN ('version', 'voided_at', 'voided_by'))"
                    + " OR (table_name = 'cash_movement' AND column_name = 'voided_at'))")).isEqualTo("0");
            // Una cuenta viva (sin closed_at) cumple ck_account_closed_at con cualquier estado que no sea de cierre, así
            // que VOIDED solo puede romper ck_account_status.
            st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (2, 1, 'OPEN', now())");
            rejects(st, "UPDATE account SET status = 'VOIDED' WHERE status = 'OPEN'", "ck_account_status");
            // En la caja los dos CHECK enumeran los estados: PostgreSQL informa el primero por orden alfabético
            // (ck_cash_session_closed). Se comprueba que rechaza y que ninguna definición admite ya VOIDED.
            rejects(st, "UPDATE cash_session SET status = 'VOIDED'", "ck_cash_session_closed");
            assertThat(scalar(st, "SELECT count(*) FROM pg_constraint WHERE conname IN ('ck_cash_session_status', "
                    + "'ck_cash_session_closed', 'ck_account_status') AND connamespace = '" + SCHEMA + "'::regnamespace "
                    + "AND pg_get_constraintdef(oid) LIKE '%VOIDED%'"))
                    .isEqualTo("0");
            assertThat(scalar(st, "SELECT count(*) FROM correction_audit_rolled_back")).isEqualTo("1");
            assertThat(scalar(st, "SELECT string_agg(version, ',') FROM flyway_schema_history")).isEqualTo("21");
            assertThat(scalar(st, "SELECT count(*) FROM payment")).isEqualTo("1");
        });
    }
}
