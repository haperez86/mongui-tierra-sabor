package co.mongui.gestion.cash.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import co.mongui.gestion.support.RoleApiIntegrationTest;
import tools.jackson.databind.JsonNode;

/**
 * Conciliación de medios electrónicos del arqueo contra PostgreSQL real (migración V18, consulta nativa de ventas por
 * medio y respuesta HTTP). Los pagos se siembran por SQL; el resto va por la API con sesión real.
 */
class CashReconciliationIntegrationTest extends RoleApiIntegrationTest {

    private static final String CASH = "/api/v1/cash-sessions";

    @BeforeEach
    void seedMethods() {
        // La limpieza previa a cada prueba vacía también los medios sembrados por V10: se restablecen.
        jdbcTemplate.update("""
                INSERT INTO payment_method (code, name, active, is_cash, sort_order) VALUES
                ('CASH', 'Efectivo', true, true, 1), ('NEQUI', 'Nequi', true, false, 2),
                ('DAVIPLATA', 'Daviplata', true, false, 3), ('TRANSFER', 'Transferencia', true, false, 4),
                ('CARD', 'Tarjeta', false, false, 5)
                """);
    }

    private long waiterId() {
        return jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'laura'", Long.class);
    }

    private long cashierId() {
        return jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'camila'", Long.class);
    }

    /** Un pago del turno con sus líneas {@code {método, monto}}: la cuenta y la mesa mínimas que exigen las claves. */
    private void payment(long sessionId, int table, Object... lines) {
        long tableId = jdbcTemplate.queryForObject(
                "INSERT INTO dining_table (number, capacity, created_at) VALUES (?, 4, now()) RETURNING id", Long.class, table);
        long accountId = jdbcTemplate.queryForObject("""
                INSERT INTO account (table_id, waiter_id, status, opened_at, closed_at) VALUES (?, ?, 'CLOSED', now(), now())
                RETURNING id
                """, Long.class, tableId, waiterId());
        long total = 0;
        for (int i = 1; i < lines.length; i += 2) {
            total += ((Number) lines[i]).longValue();
        }
        dishes(accountId, total);
        long paymentId = jdbcTemplate.queryForObject("""
                INSERT INTO payment (account_id, total, idempotency_key, cashier_id, paid_at, cash_session_id)
                VALUES (?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, accountId, total, "k-" + table, cashierId(), java.sql.Timestamp.from(Instant.now()), sessionId);
        for (int i = 0; i < lines.length; i += 2) {
            jdbcTemplate.update("INSERT INTO payment_line (payment_id, method_code, amount) VALUES (?, ?, ?)", paymentId,
                    lines[i], ((Number) lines[i + 1]).longValue());
        }
    }

    /** Un plato que vale {@code total}: la base no admite pagos por encima del total de la cuenta. */
    private void dishes(long accountId, long total) {
        long commandId = jdbcTemplate.queryForObject("""
                INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key)
                VALUES (?, 1, now(), ?, ?) RETURNING id
                """, Long.class, accountId, waiterId(), "c-" + accountId);
        long categoryId = jdbcTemplate.queryForObject(
                "INSERT INTO category (name, position, created_at) VALUES (?, 0, now()) RETURNING id", Long.class,
                "c-" + accountId);
        long productId = jdbcTemplate.queryForObject(
                "INSERT INTO product (name, category_id, price, kind, created_at) VALUES (?, ?, ?, 'DIRECT', now()) RETURNING id",
                Long.class, "p-" + accountId, categoryId, total);
        jdbcTemplate.update("""
                INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, quantity, status,
                                          routes_to_kitchen, delivered_at)
                VALUES (?, ?, ?, 'Plato', ?, 1, 'DELIVERED', false, now())
                """, commandId, accountId, productId, total);
    }

    private JsonNode body(org.springframework.test.web.servlet.ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private JsonNode method(JsonNode session, String code) {
        for (JsonNode m : session.get("electronic")) {
            if (code.equals(m.get("code").asString())) {
                return m;
            }
        }
        throw new AssertionError("Falta el medio " + code + " en " + session.get("electronic"));
    }

    @Test
    @DisplayName("el efectivo esperado no cambia con Nequi/Daviplata; cada medio se concilia aparte y queda guardado al cerrar")
    void electronicMethodsAreReconciledApartFromTheCash() throws Exception {
        long sessionId = body(as("admin", post(CASH), Map.of("openingAmount", 100_000))
                .andExpect(status().isCreated())).get("id").asLong();
        payment(sessionId, 1, "CASH", 50_000);
        payment(sessionId, 2, "NEQUI", 30_000);
        payment(sessionId, 3, "NEQUI", 10_000, "DAVIPLATA", 20_000);

        JsonNode current = body(as("admin", get(CASH + "/current"), null).andExpect(status().isOk()));
        assertThat(current.get("expectedCash").asLong()).isEqualTo(150_000); // 100.000 + 50.000: solo efectivo
        assertThat(current.get("cashSales").asLong()).isEqualTo(50_000);
        assertThat(method(current, "NEQUI").get("sales").asLong()).isEqualTo(40_000);
        assertThat(method(current, "DAVIPLATA").get("sales").asLong()).isEqualTo(20_000);
        assertThat(method(current, "NEQUI").get("reported").isNull()).isTrue();
        assertThat(current.get("electronic")).hasSize(3); // CASH no es electrónico; CARD está inactivo y sin ventas

        JsonNode counted = body(as("admin", put(CASH + "/current/count"), Map.of(
                "counts", List.of(Map.of("denomination", 100_000, "quantity", 1), Map.of("denomination", 50_000, "quantity", 1)),
                "methodReports", List.of(Map.of("methodCode", "NEQUI", "reportedAmount", 38_000))))
                .andExpect(status().isOk()));
        assertThat(counted.get("countedCash").asLong()).isEqualTo(150_000);
        assertThat(counted.get("difference").asLong()).isZero(); // la diferencia de efectivo no se mezcla con Nequi
        assertThat(method(counted, "NEQUI").get("reported").asLong()).isEqualTo(38_000);
        assertThat(method(counted, "NEQUI").get("difference").asLong()).isEqualTo(-2_000);
        assertThat(method(counted, "DAVIPLATA").get("difference").isNull()).isTrue();

        as("admin", post(CASH + "/current/close"), null).andExpect(status().isOk());
        JsonNode closed = body(as("admin", get(CASH + "/" + sessionId), null).andExpect(status().isOk()));
        assertThat(closed.get("status").asString()).isEqualTo("CLOSED");
        assertThat(closed.get("expectedCash").asLong()).isEqualTo(150_000);
        assertThat(method(closed, "NEQUI").get("reported").asLong()).isEqualTo(38_000);
        assertThat(method(closed, "NEQUI").get("sales").asLong()).isEqualTo(40_000);
    }

    @Test
    @DisplayName("un valor inválido o un medio no conciliable es 400 y no cambia lo guardado; el resto de perfiles no accede")
    void invalidReportsAreRejectedAndRolesAreEnforced() throws Exception {
        as("admin", post(CASH), Map.of("openingAmount", 0)).andExpect(status().isCreated());
        Object count = List.of(Map.of("denomination", 1_000, "quantity", 1));

        as("admin", put(CASH + "/current/count"), Map.of("counts", count,
                "methodReports", List.of(Map.of("methodCode", "NEQUI", "reportedAmount", 5_000)))).andExpect(status().isOk());
        as("admin", put(CASH + "/current/count"), Map.of("counts", count,
                "methodReports", List.of(Map.of("methodCode", "NEQUI", "reportedAmount", -1)))).andExpect(status().isBadRequest());
        as("admin", put(CASH + "/current/count"), Map.of("counts", count,
                "methodReports", List.of(Map.of("methodCode", "CASH", "reportedAmount", 1)))).andExpect(status().isBadRequest());
        as("admin", put(CASH + "/current/count"), Map.of("counts", count,
                "methodReports", List.of(Map.of("methodCode", "CARD", "reportedAmount", 1)))).andExpect(status().isBadRequest());
        as("admin", put(CASH + "/current/count"), Map.of("counts", count,
                "methodReports", List.of(Map.of("methodCode", "PAYPAL", "reportedAmount", 1)))).andExpect(status().isBadRequest());
        as("admin", put(CASH + "/current/count"), Map.of("counts", List.of(Map.of("denomination", 1_000, "quantity", -3))))
                .andExpect(status().isBadRequest());

        Long stored = jdbcTemplate.queryForObject("SELECT reported_amount FROM cash_method_report WHERE method_code = 'NEQUI'", Long.class);
        assertThat(stored).isEqualTo(5_000); // los rechazos no tocaron lo guardado
        // sin la lista no se tocan los guardados; con lista vacía se borran
        as("admin", put(CASH + "/current/count"), Map.of("counts", count)).andExpect(status().isOk());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM cash_method_report", Long.class)).isEqualTo(1);
        as("admin", put(CASH + "/current/count"), Map.of("counts", count, "methodReports", List.of())).andExpect(status().isOk());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM cash_method_report", Long.class)).isZero();

        for (String role : List.of("camila", "laura", "jorge")) {
            as(role, put(CASH + "/current/count"), Map.of("counts", count)).andExpect(status().isForbidden());
        }
    }

    @Test
    @DisplayName("la restricción de la base rechaza un valor verificado negativo aunque se salte la aplicación")
    void databaseRejectsNegativeReportedAmount() throws Exception {
        long sessionId = body(as("admin", post(CASH), Map.of("openingAmount", 0))).get("id").asLong();
        org.junit.jupiter.api.Assertions.assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                () -> jdbcTemplate.update(
                        "INSERT INTO cash_method_report (cash_session_id, method_code, reported_amount) VALUES (?, 'NEQUI', -1)", sessionId));
    }
}
