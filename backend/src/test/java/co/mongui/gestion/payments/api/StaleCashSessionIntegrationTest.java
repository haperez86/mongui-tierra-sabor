package co.mongui.gestion.payments.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.support.RoleApiIntegrationTest;

/**
 * Cierre obligatorio de la caja (RN-18) contra PostgreSQL real y con reloj fijo: con el corte por defecto (04:00 de
 * Bogotá), un turno de una jornada anterior bloquea solo el cobro.
 */
class StaleCashSessionIntegrationTest extends RoleApiIntegrationTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    private static final String CASH = "/api/v1/cash-sessions";
    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final long PRICE = 20_000;

    /** Los tokens se piden con el reloj del sistema: la validación del JWT no usa el reloj de la prueba. */
    private final Map<String, String> tokens = new HashMap<>();
    private long dish;
    private int nextTable = 1;
    private int nextCommand = 1;

    @BeforeEach
    void seed() throws Exception {
        for (String user : List.of("admin", "camila", "laura", "jorge")) {
            tokens.put(user, login(user));
        }
        jdbcTemplate.update("""
                INSERT INTO payment_method (code, name, active, is_cash, sort_order) VALUES
                ('CASH', 'Efectivo', true, true, 1), ('NEQUI', 'Nequi', true, false, 2)
                """);
        long category = idOf(call("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        dish = idOf(call("admin", post("/api/v1/products"),
                Map.of("name", "Bandeja", "categoryId", category, "price", PRICE, "kind", "DISH")));
    }

    private void nowInBogota(String localDateTime) {
        clock.fixAt(LocalDateTime.parse(localDateTime).atZone(BOGOTA).toInstant());
    }

    private ResultActions call(String user, MockHttpServletRequestBuilder request, Object body) throws Exception {
        return withToken(tokens.get(user), request, body);
    }

    private long idOf(ResultActions result) throws Exception {
        return json.readTree(result.andExpect(status().is2xxSuccessful()).andReturn().getResponse()
                .getContentAsString()).get("id").asLong();
    }

    private long openCash() throws Exception {
        return idOf(call("admin", post(CASH), Map.of("openingAmount", 50_000)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.closeRequired").value(false)));
    }

    /** Mesa nueva con un plato entregado y la cuenta pedida: lista para cobrar. */
    private long accountToPay() throws Exception {
        long table = idOf(call("admin", post("/api/v1/tables"), Map.of("number", nextTable++, "capacity", 4)));
        long account = idOf(call("laura", post(ACCOUNTS), Map.of("tableId", table)));
        long item = json.readTree(call("laura",
                post(ACCOUNTS + "/" + account + "/commands").header("Idempotency-Key", "c" + nextCommand++),
                Map.of("items", List.of(Map.of("productId", dish, "quantity", 1)))).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("items").get(0).get("id").asLong();
        move("jorge", item, "PENDING", "IN_PREPARATION");
        move("jorge", item, "IN_PREPARATION", "READY");
        move("laura", item, "READY", "DELIVERED");
        call("laura", post(ACCOUNTS + "/" + account + "/request-close"), null).andExpect(status().isOk());
        return account;
    }

    private void move(String user, long item, String from, String to) throws Exception {
        call(user, patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to)).andExpect(status().isOk());
    }

    private long accountVersion(long account) {
        return count("SELECT version FROM account WHERE id = " + account);
    }

    private long count(String sql) {
        return jdbcTemplate.queryForObject(sql, Long.class);
    }

    private ResultActions pay(long account, String key) throws Exception {
        return call("camila", post(ACCOUNTS + "/" + account + "/payment").header("Idempotency-Key", key),
                Map.of("expectedVersion", accountVersion(account),
                        "lines", List.of(Map.of("method", "CASH", "amount", PRICE))));
    }

    @Test
    @DisplayName("cobro dividido: las líneas guardadas suman el total y el arqueo solo suma el efectivo")
    void aSplitPaymentAddsUpAndOnlyCashEntersTheDrawer() throws Exception {
        nowInBogota("2026-12-22T10:00");
        openCash();
        long account = accountToPay();

        call("camila", post(ACCOUNTS + "/" + account + "/payment").header("Idempotency-Key", "split"),
                Map.of("expectedVersion", accountVersion(account), "lines", List.of(
                        Map.of("method", "CASH", "amount", 8_000, "cashReceivedAmount", 10_000),
                        Map.of("method", "NEQUI", "amount", 12_000, "reference", "NQ1"))))
                .andExpect(status().isCreated());

        assertThat(count("SELECT sum(amount) FROM payment_line")).isEqualTo(PRICE);
        call("admin", get(CASH + "/current"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.cashSales").value(8_000))
                .andExpect(jsonPath("$.expectedCash").value(58_000));
    }

    @ParameterizedTest(name = "abierta {0}, cobro {1}: bloqueado = {2}")
    @CsvSource({
            // Después de las 19:00 en UTC ya es el día siguiente, pero la jornada es la misma.
            "2026-12-22T10:00, 2026-12-22T19:30, false",
            "2026-12-22T10:00, 2026-12-22T23:59, false",
            "2026-12-22T10:00, 2026-12-23T00:30, false",
            "2026-12-22T10:00, 2026-12-23T03:59, false",
            "2026-12-22T10:00, 2026-12-23T04:00, true",
            // Abierta de madrugada: es de la jornada anterior y vence a las 04:00 de ese mismo día.
            "2026-12-23T01:30, 2026-12-23T03:59, false",
            "2026-12-23T01:30, 2026-12-23T04:00, true",
            "2026-12-23T04:00, 2026-12-24T03:59, false",
    })
    @DisplayName("el turno vence en la hora de corte de Bogotá, no a medianoche ni en UTC")
    void theShiftExpiresAtTheCutoff(String openedAt, String paidAt, boolean blocked) throws Exception {
        nowInBogota(openedAt);
        openCash();
        long account = accountToPay();

        nowInBogota(paidAt);
        call("admin", get(CASH + "/current"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.closeRequired").value(blocked));
        if (blocked) {
            pay(account, "k1").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("CASH_CLOSE_REQUIRED"));
        } else {
            pay(account, "k1").andExpect(status().isCreated());
        }
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(blocked ? 0 : 1);
    }

    @Test
    @DisplayName("el rechazo no deja rastro; tras cerrar y abrir otro turno, la misma clave cobra en el turno nuevo")
    void theRejectionLeavesNoTraceAndTheSameKeyPaysInTheNewShift() throws Exception {
        nowInBogota("2026-12-22T10:00");
        long stale = openCash();
        long account = accountToPay();
        long version = accountVersion(account);
        long cashVersion = count("SELECT version FROM cash_session WHERE id = " + stale);

        nowInBogota("2026-12-23T08:00");
        pay(account, "same-key").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CASH_CLOSE_REQUIRED"))
                .andExpect(jsonPath("$.detail").value("La caja del 22/12/2026 no se ha cerrado. "
                        + "El administrador debe cerrarla y abrir un nuevo turno para seguir cobrando."));
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM account WHERE id = ?", String.class, account))
                .isEqualTo("PAYMENT_REQUESTED");
        assertThat(accountVersion(account)).isEqualTo(version);
        assertThat(count("SELECT version FROM cash_session WHERE id = " + stale)).isEqualTo(cashVersion);
        assertThat(count("SELECT count(*) FROM payment")).isZero();
        assertThat(count("SELECT count(*) FROM payment_line")).isZero();
        assertThat(count("SELECT count(*) FROM idempotency_key WHERE key = 'same-key'")).isZero();

        // El turno vencido se puede operar y cerrar: ingreso, arqueo y cierre.
        call("admin", post(CASH + "/current/movements").header("Idempotency-Key", "m1"),
                Map.of("type", "IN", "amount", 10_000, "reason", "Base extra")).andExpect(status().isCreated());
        call("admin", put(CASH + "/current/count"),
                Map.of("counts", List.of(Map.of("denomination", 20_000, "quantity", 3)))).andExpect(status().isOk())
                .andExpect(jsonPath("$.closeRequired").value(true)).andExpect(jsonPath("$.difference").value(0));
        call("admin", post(CASH + "/current/close"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CLOSED")).andExpect(jsonPath("$.closeRequired").value(false));
        call("admin", get(CASH + "/" + stale), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.closeRequired").value(false));

        // Sin caja abierta el código sigue siendo el de siempre.
        pay(account, "same-key").andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("CASH_CLOSED"));

        long fresh = openCash();
        pay(account, "same-key").andExpect(status().isCreated()).andExpect(header().doesNotExist("Idempotency-Replayed"));
        assertThat(count("SELECT cash_session_id FROM payment WHERE account_id = " + account)).isEqualTo(fresh);
        assertThat(count("SELECT count(*) FROM payment WHERE cash_session_id = " + stale)).isZero();
    }

    @Test
    @DisplayName("con el turno vencido solo se bloquea el cobro: mesas, comandas, cocina, pedir la cuenta y liberar siguen")
    void onlyThePaymentIsBlocked() throws Exception {
        nowInBogota("2026-12-22T10:00");
        openCash();

        nowInBogota("2026-12-23T08:00");
        long account = accountToPay(); // abre mesa, envía la comanda, cocina la despacha y se pide la cuenta
        pay(account, "k1").andExpect(status().isConflict());

        long table = idOf(call("admin", post("/api/v1/tables"), Map.of("number", nextTable++, "capacity", 2)));
        long empty = idOf(call("laura", post(ACCOUNTS), Map.of("tableId", table)));
        call("admin", post("/api/v1/tables/" + table + "/release"),
                Map.of("expectedVersion", accountVersion(empty), "force", false)).andExpect(status().isOk());

        // Una corrección del administrador: anular el turno vencido, que no tiene cobros.
        long session = count("SELECT id FROM cash_session");
        call("admin", post("/api/v1/corrections/cash-sessions/" + session + "/void"),
                Map.of("expectedVersion", count("SELECT version FROM cash_session"), "reason", "Turno olvidado de prueba"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("el cajero no ve la caja aunque esté vencida: GET /cash-sessions/current sigue siendo solo ADMIN")
    void theCashierStillCannotReadTheCash() throws Exception {
        nowInBogota("2026-12-22T10:00");
        openCash();
        nowInBogota("2026-12-23T08:00");
        call("camila", get(CASH + "/current"), null).andExpect(status().isForbidden());
    }
}
