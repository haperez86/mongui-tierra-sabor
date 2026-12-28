package co.mongui.gestion.payments;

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
 * V25 (repeated payment methods) and its rollback on the real V1-V24 schema with data, in an isolated schema of the
 * test database. Plain JDBC, like {@code V24MigrationTest}: it never touches {@code public}.
 */
@EnabledIfEnvironmentVariable(named = "DB_TEST_URL", matches = ".+")
class V25MigrationTest {

    private static final String SCHEMA = "mig_v25_test";

    private static final String ROWS = "SELECT string_agg(concat_ws('|', id, payment_id, method_code, amount), ';' "
            + "ORDER BY id) FROM payment_line";

    private static Connection connect() throws SQLException {
        String url = System.getenv("DB_TEST_URL");
        String withoutQuery = url.contains("?") ? url.substring(0, url.indexOf('?')) : url;
        if (!withoutQuery.substring(withoutQuery.lastIndexOf('/') + 1).endsWith("_test")) {
            throw new IllegalStateException("El nombre de la base de DB_TEST_URL debe terminar en _test; se aborta.");
        }
        Connection connection = DriverManager.getConnection(url, System.getenv("DB_TEST_USER"),
                System.getenv("DB_TEST_PASSWORD"));
        try (Statement st = connection.createStatement()) {
            st.execute("SET search_path TO " + SCHEMA);
        }
        return connection;
    }

    private static int number(String file) {
        return Integer.parseInt(file.substring(1, file.indexOf("__")));
    }

    private static List<String> scriptsBelow(int version) throws Exception {
        try (var files = Files.list(Path.of("src", "main", "resources", "db", "migration"))) {
            return files.map(f -> f.getFileName().toString()).filter(f -> number(f) < version)
                    .sorted((a, b) -> Integer.compare(number(a), number(b))).toList();
        }
    }

    private static String script(String file) throws Exception {
        return new ClassPathResource("db/migration/" + file).getContentAsString(StandardCharsets.UTF_8);
    }

    private static String scalar(Statement st, String sql) throws SQLException {
        try (ResultSet rs = st.executeQuery(sql)) {
            rs.next();
            return rs.getString(1);
        }
    }

    private static String line(String method, long amount) {
        return "INSERT INTO payment_line (payment_id, method_code, amount) VALUES (1, '" + method + "', " + amount + ")";
    }

    private interface Body {
        void run(Statement st) throws Exception;
    }

    /** V1-V24 with one paid account of 1.000 split in cash and Nequi. */
    private static void inSchema(Body body) throws Exception {
        try (Connection connection = connect(); Statement st = connection.createStatement()) {
            st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            st.execute("CREATE SCHEMA " + SCHEMA);
            try {
                for (String file : scriptsBelow(25)) {
                    st.execute(script(file));
                }
                st.execute("INSERT INTO app_user (username, full_name, password_hash, role, created_at) VALUES "
                        + "('caja', 'Caja', 'x', 'CASHIER', now())");
                st.execute("INSERT INTO dining_table (number, capacity, created_at) VALUES (1, 4, now())");
                st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at, closed_at) VALUES "
                        + "(1, 1, 'CLOSED', now(), now())");
                st.execute("INSERT INTO category (name, position, created_at) VALUES ('Platos', 0, now())");
                st.execute("INSERT INTO product (name, category_id, price, kind, created_at) VALUES ('Sopa', 1, 500, 'DISH', now())");
                st.execute("INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key) VALUES (1, 1, now(), 1, 'a')");
                st.execute("INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, quantity, "
                        + "status, routes_to_kitchen, delivered_at) VALUES (1, 1, 1, 'Sopa', 500, 2, 'DELIVERED', true, now())");
                st.execute("INSERT INTO cash_session (status, opening_amount, opened_by, opened_at) VALUES ('OPEN', 0, 1, now())");
                st.execute("INSERT INTO payment (account_id, total, idempotency_key, cashier_id, paid_at, cash_session_id) "
                        + "VALUES (1, 1000, 'k1', 1, now(), 1)");
                st.execute(line("CASH", 400));
                st.execute(line("NEQUI", 600));
                body.run(st);
            } finally {
                st.execute("ROLLBACK");
                st.execute("SET search_path TO public");
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            }
        }
    }

    @Test
    @DisplayName("V25 keeps every line, allows a repeated electronic method and still refuses a second cash line")
    void migrationKeepsData() throws Exception {
        inSchema(st -> {
            String before = scalar(st, ROWS);

            st.execute(script("V25__repeated_payment_methods.sql"));

            assertThat(scalar(st, ROWS)).isEqualTo(before);
            st.execute(line("NEQUI", 100));
            assertThatThrownBy(() -> st.execute(line("CASH", 100))).hasMessageContaining("uq_payment_line_cash");
        });
    }

    @Test
    @DisplayName("rollback refuses while a payment repeats a method and restores V24 otherwise")
    void rollbackScript() throws Exception {
        inSchema(st -> {
            st.execute(script("V25__repeated_payment_methods.sql"));
            st.execute("CREATE TABLE flyway_schema_history (version varchar(10))");
            String rollback = Files.readString(
                    Path.of("..", "deploy", "rollback", "V25__repeated_payment_methods_rollback.sql"));
            st.execute(line("NEQUI", 100));
            assertThatThrownBy(() -> st.execute(rollback)).hasMessageContaining("Reversa abortada");
            st.execute("ROLLBACK");
            assertThat(scalar(st, "SELECT count(*) FROM payment_line")).isEqualTo("3");

            st.execute("DELETE FROM payment_line WHERE amount = 100");
            st.execute(rollback);

            assertThatThrownBy(() -> st.execute(line("NEQUI", 100))).hasMessageContaining("uq_payment_line_method");
        });
    }
}
