package co.mongui.gestion.accounts.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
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
 * V9 sobre el esquema real de V1 a V8: corre las migraciones en un esquema aislado de la base de pruebas, comprueba
 * que no altera las filas existentes y que las restricciones de cuentas, comandas, platos y notificaciones se
 * cumplen.
 *
 * <p>Prueba JDBC pura: no levanta Spring, no corre {@code flyway.clean()} ni vacía {@code public}. Lee la conexión de
 * {@code DB_TEST_URL}, {@code DB_TEST_USER} y {@code DB_TEST_PASSWORD}, se aborta si la base no termina en
 * {@code _test} y su único efecto es crear y borrar el esquema {@value #SCHEMA}.
 */
@EnabledIfEnvironmentVariable(named = "DB_TEST_URL", matches = ".+")
class V9MigrationTest {

    private static final String SCHEMA = "mig_v9_test";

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

    private static String scalar(Statement st, String sql) throws SQLException {
        try (ResultSet rs = st.executeQuery(sql)) {
            if (!rs.next()) {
                throw new SQLException("La consulta no devolvió filas: " + sql);
            }
            return rs.getString(1);
        }
    }

    private static void rejects(Statement st, String sql, String constraint) {
        assertThatThrownBy(() -> st.execute(sql)).isInstanceOf(SQLException.class).hasMessageContaining(constraint);
    }

    @Test
    @DisplayName("S1 V9 es aditiva y sus restricciones impiden cuentas duplicadas, comandas repetidas y notificaciones dobles")
    void v9IsAdditiveAndEnforcesItsConstraints() throws Exception {
        try (Connection connection = DriverManager.getConnection(requireTestDatabaseUrl(),
                System.getenv("DB_TEST_USER"), System.getenv("DB_TEST_PASSWORD"));
                Statement st = connection.createStatement()) {
            st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            st.execute("CREATE SCHEMA " + SCHEMA);
            try {
                st.execute("SET search_path TO " + SCHEMA);
                for (String file : List.of("V1__create_app_user.sql", "V2__create_idempotency_key.sql",
                        "V3__create_category.sql", "V4__create_product.sql", "V5__create_dining_table.sql",
                        "V6__create_inventory.sql", "V7__inventory_master_catalog.sql",
                        "V8__inventory_units_recipes.sql")) {
                    st.execute(script(file));
                }
                st.execute("INSERT INTO app_user (username, full_name, password_hash, role, created_at) VALUES "
                        + "('mesero1', 'Mesero Uno', 'x', 'WAITER', now()), ('mesero2', 'Mesero Dos', 'x', 'WAITER', now())");
                st.execute("INSERT INTO category (name, position, created_at) VALUES ('Platos', 0, now())");
                st.execute("INSERT INTO product (name, category_id, price, kind, active, created_at) "
                        + "VALUES ('Sopa', 1, 4000, 'DISH', true, now())");
                st.execute("INSERT INTO dining_table (number, capacity, created_at) VALUES (1, 4, now()), (2, 4, now())");
                String usersBefore = scalar(st, "SELECT count(*) FROM app_user");
                String productsBefore = scalar(st, "SELECT count(*) FROM product");

                st.execute(script("V9__accounts_commands_kitchen.sql"));

                assertThat(scalar(st, "SELECT count(*) FROM app_user")).isEqualTo(usersBefore);
                assertThat(scalar(st, "SELECT count(*) FROM product")).isEqualTo(productsBefore);

                // Cuenta: una sola no cerrada por mesa; cerrada exige closed_at y libera la mesa.
                st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 1, 'OPEN', now())");
                assertThat(scalar(st, "SELECT ticket_number FROM account WHERE id = 1")).isEqualTo("1");
                rejects(st, "INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 2, 'OPEN', now())",
                        "uq_account_table_not_closed");
                st.execute("UPDATE account SET status = 'PAYMENT_REQUESTED' WHERE id = 1");
                rejects(st, "INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 2, 'OPEN', now())",
                        "uq_account_table_not_closed");
                rejects(st, "UPDATE account SET status = 'CLOSED' WHERE id = 1", "ck_account_closed_at");
                rejects(st, "UPDATE account SET status = 'INVALID' WHERE id = 1", "ck_account_status");
                st.execute("UPDATE account SET status = 'CLOSED', closed_at = now() WHERE id = 1");
                st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (1, 2, 'OPEN', now())");
                String id2 = scalar(st, "SELECT id FROM account WHERE table_id = 1 AND waiter_id = 2 AND status = 'OPEN'");
                String ticket1 = scalar(st, "SELECT ticket_number FROM account WHERE id = 1");
                String ticket2 = scalar(st, "SELECT ticket_number FROM account WHERE id = " + id2);
                // ticket_number se genera por secuencia propia: debe ser numérico y distinto del de la primera cuenta
                assertThat(ticket2).matches("\\d+");
                assertThat(Integer.parseInt(ticket2)).isGreaterThan(Integer.parseInt(ticket1));

                // Comanda: secuencia y clave de idempotencia únicas por cuenta.
                st.execute("INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key) "
                        + "VALUES (" + id2 + ", 1, now(), 2, 'k1')");
                String commandId = scalar(st, "SELECT id FROM command WHERE account_id = " + id2 + " AND idempotency_key = 'k1'");
                rejects(st, "INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key) "
                        + "VALUES (" + id2 + ", 2, now(), 2, 'k1')", "uq_command_account_key");
                rejects(st, "INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key) "
                        + "VALUES (" + id2 + ", 1, now(), 2, 'k2')", "uq_command_account_sequence");
                st.execute("INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key) "
                        + "VALUES (1, 1, now(), 1, 'k1')");

                // Plato: cantidad positiva, nota de hasta 140, estado válido y cancelación coherente.
                String item = "INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, "
                        + "quantity, note, status, routes_to_kitchen) VALUES (" + commandId + ", " + id2 + ", 1, 'Sopa', 4000, %s, %s, '%s', true)";
                rejects(st, item.formatted("0", "NULL", "PENDING"), "ck_command_item_quantity");
                rejects(st, item.formatted("1", "'" + " ".repeat(140) + "'", "PENDING"), "ck_command_item_note");
                rejects(st, item.formatted("1", "NULL", "OTHER"), "ck_command_item_status");
                rejects(st, item.formatted("1", "NULL", "CANCELLED"), "ck_command_item_cancelled");
                st.execute(item.formatted("2", "'sin sal'", "PENDING"));
                String commandItem1Id = scalar(st, "SELECT id FROM command_item WHERE command_id = " + commandId
                        + " AND quantity = 2");
                st.execute(item.formatted("1", "'" + "x".repeat(140) + "'", "READY"));
                String commandItem2Id = scalar(st, "SELECT id FROM command_item WHERE command_id = " + commandId
                        + " AND quantity = 1");

                // Notificación: una por plato y tipo, una por comanda y tipo, y event_seq creciente.
                String notification = "INSERT INTO notification (kind, command_item_id, command_id, recipient_id, "
                        + "payload, created_at) VALUES ('%s', %s, " + commandId + ", 2, '{}', now())";
                st.execute(notification.formatted("ITEM_READY", commandItem1Id));
                rejects(st, notification.formatted("ITEM_READY", commandItem1Id), "uq_notification_item");
                rejects(st, notification.formatted("ITEM_READY", "NULL"), "ck_notification_target");
                rejects(st, notification.formatted("COMMAND_COMPLETE", commandItem1Id), "ck_notification_target");
                st.execute(notification.formatted("ITEM_READY", commandItem2Id));
                st.execute(notification.formatted("COMMAND_COMPLETE", "NULL"));
                rejects(st, notification.formatted("COMMAND_COMPLETE", "NULL"), "uq_notification_command");
                // Los intentos rechazados también consumen números: solo importa que crezcan sin repetirse.
                assertThat(scalar(st, "SELECT count(*) FROM notification n WHERE event_seq > COALESCE("
                        + "(SELECT max(event_seq) FROM notification p WHERE p.id < n.id), 0)")).isEqualTo("3");
                rejects(st, "UPDATE notification SET status = 'INVALID' WHERE id = 1", "ck_notification_status");
            } finally {
                st.execute("RESET search_path");
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            }
        }
    }
}
