package co.mongui.gestion.cash.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import co.mongui.gestion.support.RoleApiIntegrationTest;
import tools.jackson.databind.JsonNode;

/** Historial de caja contra PostgreSQL real: filtro de estado y movimientos de todos los turnos. */
class CashHistoryIntegrationTest extends RoleApiIntegrationTest {

    private static final String CASH = "/api/v1/cash-sessions";

    private long adminId() {
        return jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'admin'", Long.class);
    }

    private long session(String status) {
        boolean closed = !status.equals("OPEN");
        return jdbcTemplate.queryForObject("""
                INSERT INTO cash_session (status, opening_amount, opened_by, opened_at, closed_by, closed_at,
                    expected_cash, counted_cash, difference, voided_by, voided_at)
                VALUES (?, 100000, ?, now(), ?, CASE WHEN ? THEN now() END, ?, ?, ?, ?, CASE WHEN ? THEN now() END)
                RETURNING id
                """, Long.class, status, adminId(), closed ? adminId() : null, closed,
                closed ? 100000 : null, closed ? 100000 : null, closed ? 0 : null,
                status.equals("VOIDED") ? adminId() : null, status.equals("VOIDED"));
    }

    private void movement(long sessionId, String type, long amount, String reason, boolean voided) {
        jdbcTemplate.update("""
                INSERT INTO cash_movement (cash_session_id, type, amount, reason, user_id, created_at, voided_at)
                VALUES (?, ?, ?, ?, ?, now(), CASE WHEN ? THEN now() END)
                """, sessionId, type, amount, reason, adminId(), voided);
    }

    private JsonNode read(String url) throws Exception {
        return json.readTree(as("admin", get(url), null).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString());
    }

    @Test
    @DisplayName("sin status solo salen los cerrados; con OPEN o ALL aparece el abierto y nunca el anulado")
    void statusFilter() throws Exception {
        long closed = session("CLOSED");
        long open = session("OPEN");
        session("VOIDED");

        assertThat(read(CASH).get("sessions")).hasSize(1);
        assertThat(read(CASH).get("sessions").get(0).get("id").asLong()).isEqualTo(closed);
        JsonNode openRow = read(CASH + "?status=OPEN").get("sessions").get(0);
        assertThat(openRow.get("id").asLong()).isEqualTo(open);
        assertThat(openRow.get("status").asString()).isEqualTo("OPEN");
        assertThat(openRow.get("expectedCash").asLong()).isEqualTo(100000);
        assertThat(openRow.get("countedCash").isNull()).isTrue();
        assertThat(read(CASH + "?status=ALL").get("sessions")).hasSize(2);
    }

    @Test
    @DisplayName("los movimientos de todos los turnos se filtran por tipo y turno y omiten los anulados")
    void movementHistory() throws Exception {
        long first = session("CLOSED");
        long second = session("OPEN");
        movement(first, "IN", 20000, "Aporte", false);
        movement(second, "OUT", 5000, "Hielo", false);
        movement(second, "OUT", 9000, "Anulado", true);

        assertThat(read(CASH + "/movements").get("totalElements").asInt()).isEqualTo(2);
        assertThat(read(CASH + "/movements?type=IN").get("movements").get(0).get("reason").asString())
                .isEqualTo("Aporte");
        JsonNode bySession = read(CASH + "/movements?sessionId=" + second);
        assertThat(bySession.get("movements")).hasSize(1);
        assertThat(bySession.get("movements").get(0).get("userName").asString()).isEqualTo("Administrador");
        as("camila", get(CASH + "/movements"), null).andExpect(status().isForbidden());
    }
}
