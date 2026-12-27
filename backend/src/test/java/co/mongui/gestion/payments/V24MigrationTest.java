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
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;

/**
 * V24 (partial payments) and its rollback on the real V1-V23 schema with data, in an isolated schema of the test
 * database. Plain JDBC, like {@code V22MigrationTest}: it never touches {@code public}.
 */
@EnabledIfEnvironmentVariable(named = "DB_TEST_URL", matches = ".+")
class V24MigrationTest {

    private static final String SCHEMA = "mig_v24_test";

    /** Totals per cash shift and overall, as the cash and report queries read them. */
    private static final String TOTALS = """
            SELECT string_agg(row_text, ';' ORDER BY row_text) FROM (
                SELECT 'shift ' || p.cash_session_id || ' ' || pl.method_code || ' ' || sum(pl.amount) AS row_text
                FROM payment p JOIN payment_line pl ON pl.payment_id = p.id WHERE p.status = 'ACTIVE'
                GROUP BY p.cash_session_id, pl.method_code
                UNION ALL
                SELECT 'sales ' || count(*) || ' ' || sum(total) FROM payment WHERE status = 'ACTIVE'
                UNION ALL
                SELECT 'product ' || ci.product_name || ' ' || sum(ci.quantity) FROM command_item ci
                JOIN payment p ON p.account_id = ci.account_id WHERE p.status = 'ACTIVE' AND ci.status <> 'CANCELLED'
                GROUP BY ci.product_name
            ) t
            """;

    private static String url() {
        String url = System.getenv("DB_TEST_URL");
        String withoutQuery = url.contains("?") ? url.substring(0, url.indexOf('?')) : url;
        if (!withoutQuery.substring(withoutQuery.lastIndexOf('/') + 1).endsWith("_test")) {
            throw new IllegalStateException("El nombre de la base de DB_TEST_URL debe terminar en _test; se aborta.");
        }
        return url;
    }

    private static Connection connect() throws SQLException {
        Connection connection = DriverManager.getConnection(url(), System.getenv("DB_TEST_USER"),
                System.getenv("DB_TEST_PASSWORD"));
        try (Statement st = connection.createStatement()) {
            st.execute("SET search_path TO " + SCHEMA);
        }
        return connection;
    }

    private static List<String> scriptsBelow(int version) throws Exception {
        Path dir = Path.of("src", "main", "resources", "db", "migration");
        try (var files = Files.list(dir)) {
            return files.map(f -> f.getFileName().toString()).filter(f -> number(f) < version)
                    .sorted((a, b) -> Integer.compare(number(a), number(b))).toList();
        }
    }

    private static int number(String file) {
        return Integer.parseInt(file.substring(1, file.indexOf("__")));
    }

    private static String script(String file) throws Exception {
        return new ClassPathResource("db/migration/" + file).getContentAsString(StandardCharsets.UTF_8);
    }

    private static String rollback() throws Exception {
        return Files.readString(Path.of("..", "deploy", "rollback", "V24__partial_payments_rollback.sql"),
                StandardCharsets.UTF_8);
    }

    private static String scalar(Statement st, String sql) throws SQLException {
        try (ResultSet rs = st.executeQuery(sql)) {
            rs.next();
            return rs.getString(1);
        }
    }

    private static String payment(long account, long total, String key) {
        return "INSERT INTO payment (account_id, total, idempotency_key, cashier_id, paid_at, cash_session_id) VALUES ("
                + account + ", " + total + ", '" + key + "', 2, now(), 1)";
    }

    private interface Body {
        void run(Statement st) throws Exception;
    }

    /** V1-V23 with one paid account of 1.000 (id 1) and one unpaid account of 1.000 (id 2). */
    private static void inSchema(Body body) throws Exception {
        try (Connection connection = connect(); Statement st = connection.createStatement()) {
            st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            st.execute("CREATE SCHEMA " + SCHEMA);
            try {
                for (String file : scriptsBelow(24)) {
                    st.execute(script(file));
                }
                st.execute("INSERT INTO app_user (username, full_name, password_hash, role, created_at) VALUES "
                        + "('mesero1', 'Mesero', 'x', 'WAITER', now()), ('caja', 'Caja', 'x', 'CASHIER', now())");
                st.execute("INSERT INTO dining_table (number, capacity, created_at) VALUES (1, 4, now()), (2, 4, now())");
                st.execute("INSERT INTO account (table_id, waiter_id, status, opened_at, closed_at) VALUES "
                        + "(1, 1, 'CLOSED', now(), now()), (2, 1, 'PAYMENT_REQUESTED', now(), null)");
                st.execute("INSERT INTO category (name, position, created_at) VALUES ('Platos', 0, now())");
                st.execute("INSERT INTO product (name, category_id, price, kind, created_at) VALUES ('Sopa', 1, 500, 'DISH', now())");
                st.execute("INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key) VALUES "
                        + "(1, 1, now(), 1, 'a'), (2, 1, now(), 1, 'b')");
                st.execute("INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, quantity, "
                        + "status, routes_to_kitchen, delivered_at) VALUES (1, 1, 1, 'Sopa', 500, 2, 'DELIVERED', true, now()), "
                        + "(2, 2, 1, 'Sopa', 500, 2, 'DELIVERED', true, now())");
                st.execute("INSERT INTO cash_session (status, opening_amount, opened_by, opened_at) VALUES ('OPEN', 0, 2, now())");
                st.execute(payment(1, 1000, "k1"));
                st.execute("INSERT INTO payment_line (payment_id, method_code, amount) VALUES (1, 'CASH', 1000)");
                body.run(st);
            } finally {
                st.execute("ROLLBACK");
                st.execute("SET search_path TO public");
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            }
        }
    }

    /** A refused rollback leaves the V24 schema and every payment in place. */
    private static void assertUntouched(Statement st, String payments) throws SQLException {
        assertThat(scalar(st, "SELECT count(*) FROM payment")).isEqualTo(payments);
        assertThat(scalar(st, "SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_payment_within_account_total' "
                + "AND tgrelid = 'payment'::regclass")).isEqualTo("1");
        assertThat(scalar(st, "SELECT count(*) FROM information_schema.columns WHERE table_schema = '" + SCHEMA
                + "' AND column_name IN ('balance_after', 'written_off_amount')")).isEqualTo("2");
    }

    @Test
    @DisplayName("case 14: V24 keeps the existing payments, per-shift totals and report figures")
    void migrationKeepsFigures() throws Exception {
        inSchema(st -> {
            String before = scalar(st, TOTALS);
            String rows = scalar(st, "SELECT string_agg(concat_ws('|', id, account_id, total, paid_at, status), ';') FROM payment");

            st.execute(script("V24__partial_payments.sql"));

            assertThat(scalar(st, TOTALS)).isEqualTo(before);
            assertThat(scalar(st, "SELECT string_agg(concat_ws('|', id, account_id, total, paid_at, status), ';') FROM payment"))
                    .isEqualTo(rows);
            assertThat(scalar(st, "SELECT count(*) FROM payment WHERE balance_after IS NOT NULL")).isEqualTo("0");
        });
    }

    @Test
    @DisplayName("the trigger alone stops two simultaneous inserts that together exceed the balance")
    void triggerSerializesConcurrentInserts() throws Exception {
        inSchema(st -> {
            st.execute(script("V24__partial_payments.sql"));
            try (Connection first = connect(); Connection second = connect();
                    Statement a = first.createStatement(); Statement b = second.createStatement()) {
                first.setAutoCommit(false);
                second.setAutoCommit(false);
                a.execute(payment(2, 700, "c1")); // holds the account row until commit; no application lock involved
                CompletableFuture<Throwable> blocked = CompletableFuture.supplyAsync(() -> {
                    try {
                        b.execute(payment(2, 700, "c2"));
                        second.commit();
                        return null;
                    } catch (SQLException e) {
                        return e;
                    }
                });
                Thread.sleep(500);
                assertThat(blocked).isNotDone();
                first.commit();

                assertThat(blocked.get(10, TimeUnit.SECONDS)).hasMessageContaining("payment exceeds account balance");
                second.rollback();
            }
            assertThat(scalar(st, "SELECT sum(total) FROM payment WHERE account_id = 2")).isEqualTo("700");
        });
    }

    @Test
    @DisplayName("rollback restores V23 without partial payments and refuses when an account has two payments")
    void rollbackScript() throws Exception {
        inSchema(st -> {
            st.execute(script("V24__partial_payments.sql"));
            st.execute("CREATE TABLE flyway_schema_history (version varchar(10))");
            st.execute(payment(2, 400, "p1"));
            st.execute(payment(2, 600, "p2"));
            List<String> errors = new ArrayList<>();
            assertThatThrownBy(() -> st.execute(rollback())).satisfies(e -> errors.add(e.getMessage()));
            assertThat(errors.get(0)).contains("Reversa abortada");
            st.execute("ROLLBACK");
            assertUntouched(st, "3");

            st.execute("DELETE FROM payment WHERE idempotency_key = 'p2'");
            // Un solo pago por cuenta, pero con saldo no cobrado: también se detiene.
            st.execute("UPDATE account SET status = 'CANCELLED', closed_at = now(), written_off_amount = 600 WHERE id = 2");
            assertThatThrownBy(() -> st.execute(rollback())).hasMessageContaining("Reversa abortada");
            st.execute("ROLLBACK");
            assertUntouched(st, "2");
            assertThat(scalar(st, "SELECT written_off_amount FROM account WHERE id = 2")).isEqualTo("600");
            st.execute("UPDATE account SET status = 'PAYMENT_REQUESTED', closed_at = null, written_off_amount = null WHERE id = 2");
            // Una cuenta viva con un solo abono: la versión anterior no podría cobrarla.
            assertThatThrownBy(() -> st.execute(rollback())).hasMessageContaining("Reversa abortada");
            st.execute("ROLLBACK");
            assertUntouched(st, "2");
            st.execute("UPDATE account SET status = 'CLOSED', closed_at = now() WHERE id = 2");
            st.execute(rollback());

            assertThatThrownBy(() -> st.execute(payment(2, 100, "p3"))).hasMessageContaining("uq_payment_account");
        });
    }
}
