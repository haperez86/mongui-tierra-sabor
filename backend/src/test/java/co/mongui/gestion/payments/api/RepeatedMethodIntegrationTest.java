package co.mongui.gestion.payments.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.ResultActions;

import co.mongui.gestion.payments.application.PaymentService;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import tools.jackson.databind.JsonNode;

/**
 * Repeated payment methods end to end against PostgreSQL: the cases of {@code odd/tasks/medios-repetidos.md}, on an
 * account of 200.000 (four plates of 50.000).
 */
class RepeatedMethodIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";

    @Autowired
    private PaymentService paymentService;

    private long account;
    private int keys;

    private record Answer(int status, JsonNode body) {
        String code() {
            return body.path("code").asString("");
        }
    }

    @BeforeEach
    void seed() throws Exception {
        jdbcTemplate.update("""
                INSERT INTO payment_method (code, name, active, is_cash, sort_order) VALUES
                ('CASH', 'Efectivo', true, true, 1), ('NEQUI', 'Nequi', true, false, 2),
                ('DAVIPLATA', 'Daviplata', true, false, 3), ('TRANSFER', 'Transferencia', true, false, 4),
                ('CARD', 'Tarjeta', true, false, 5)
                """);
        long category = ok(as("admin", post("/api/v1/categories"), Map.of("name", "Platos"))).get("id").asLong();
        long plate = ok(as("admin", post("/api/v1/products"),
                Map.of("name", "Bandeja", "categoryId", category, "price", 50_000, "kind", "DISH"))).get("id").asLong();
        long table = ok(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 8))).get("id").asLong();
        account = ok(as("laura", post(ACCOUNTS), Map.of("tableId", table))).get("id").asLong();
        long item = ok(as("laura", post(ACCOUNTS + "/" + account + "/commands").header("Idempotency-Key", "c1"),
                Map.of("items", List.of(Map.of("productId", plate, "quantity", 4))))).get("items").get(0).get("id")
                .asLong();
        for (String[] step : new String[][] { { "jorge", "PENDING", "IN_PREPARATION" },
                { "jorge", "IN_PREPARATION", "READY" }, { "laura", "READY", "DELIVERED" } }) {
            ok(as(step[0], patch("/api/v1/items/" + item + "/status"), Map.of("from", step[1], "to", step[2])));
        }
        ok(as("admin", post("/api/v1/cash-sessions"), Map.of("openingAmount", 100_000)));
        ok(as("laura", post(ACCOUNTS + "/" + account + "/request-close"), null));
    }

    // ---- helpers

    private Answer answer(ResultActions result) throws Exception {
        var response = result.andReturn().getResponse();
        String text = response.getContentAsString();
        return new Answer(response.getStatus(), json.readTree(text.isEmpty() ? "{}" : text));
    }

    private JsonNode ok(ResultActions result) throws Exception {
        Answer answer = answer(result);
        assertThat(answer.status()).as(answer.body().toString()).isBetween(200, 299);
        return answer.body();
    }

    private static Map<String, Object> line(String method, long amount, String reference) {
        return reference == null ? Map.of("method", method, "amount", amount)
                : Map.of("method", method, "amount", amount, "reference", reference);
    }

    private Answer submit(String path, boolean confirm, List<Map<String, Object>> lines) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("expectedVersion",
                jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, account));
        body.put("lines", lines);
        if (confirm) {
            body.put("confirmDuplicate", true);
        }
        return answer(as("camila",
                post(ACCOUNTS + "/" + account + path).header("Idempotency-Key", "p" + (++keys)), body));
    }

    private Answer payAll(boolean confirm, List<Map<String, Object>> lines) throws Exception {
        return submit("/payment", confirm, lines);
    }

    private long count(String sql) {
        return jdbcTemplate.queryForObject(sql, Long.class);
    }

    private static final List<Map<String, Object>> TABLE_OF_FOUR = List.of(line("NEQUI", 50_000, "A1"),
            line("NEQUI", 50_000, "B2"), line("NEQUI", 60_000, "C3"), line("CASH", 40_000, null));

    private static final List<String> FOUR_LINES = List.of("NEQUI 50000 A1", "NEQUI 50000 B2", "NEQUI 60000 C3",
            "CASH 40000 ");

    private static String described(JsonNode line) {
        return line.get("method").asString() + " " + line.get("amount").asLong() + " " + line.path("reference").asString("");
    }

    // ---- cases

    @Test
    @DisplayName("cases 1, 5 and 6: four payments keep their method, value and reference in cash, reports and receipts")
    void fourPayersKeepTheirOwnPayment() throws Exception {
        Answer paid = payAll(true, TABLE_OF_FOUR);

        assertThat(paid.status()).as(paid.body().toString()).isEqualTo(201);
        assertThat(count("SELECT count(*) FROM payment_line")).isEqualTo(4);

        JsonNode cash = ok(as("admin", get("/api/v1/cash-sessions/current"), null));
        assertThat(cash.get("expectedCash").asLong()).isEqualTo(140_000);
        assertThat(cash.get("electronic")).anySatisfy(m -> {
            assertThat(m.get("code").asString()).isEqualTo("NEQUI");
            assertThat(m.get("sales").asLong()).isEqualTo(160_000);
        });

        JsonNode receipt = ok(as("camila", get(ACCOUNTS + "/" + account + "/payment"), null));
        assertThat(receipt.get("lines")).hasSize(4);
        assertThat(receipt.get("lines")).extracting(RepeatedMethodIntegrationTest::described)
                .containsExactlyInAnyOrderElementsOf(FOUR_LINES);

        JsonNode history = ok(as("camila", get("/api/v1/cashier/me/payments?size=10&page=0"), null));
        assertThat(history.get("content").get(0).get("lines")).extracting(RepeatedMethodIntegrationTest::described)
                .containsExactlyInAnyOrderElementsOf(FOUR_LINES);
        JsonNode summary = ok(as("camila", get("/api/v1/cashier/me/summary"), null));
        assertThat(summary.get("payments").asLong()).isEqualTo(1);
        assertThat(summary.get("methods")).anySatisfy(m -> {
            assertThat(m.get("method").asString()).isEqualTo("NEQUI");
            assertThat(m.get("payments").asLong()).isEqualTo(3);
            assertThat(m.get("amount").asLong()).isEqualTo(160_000);
        });
    }

    @ParameterizedTest
    @ValueSource(strings = { "NEQUI", "DAVIPLATA", "TRANSFER", "CARD" })
    @DisplayName("case 2: a reference repeated for the same method, even in other case, is rejected")
    void repeatedReferenceInOneCharge(String method) throws Exception {
        Answer paid = payAll(true, List.of(line(method, 120_000, "A1"), line(method, 80_000, " a1 ")));

        assertThat(paid.status()).isEqualTo(409);
        assertThat(paid.code()).isEqualTo("PAYMENT_REFERENCE_REPEATED");
        // Which line: the screen marks it.
        assertThat(paid.body().get("method").asString()).isEqualTo(method);
        assertThat(paid.body().get("reference").asString()).isEqualToIgnoringCase("a1");
        assertThat(count("SELECT count(*) FROM payment")).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = { "NEQUI", "DAVIPLATA", "TRANSFER", "CARD" })
    @DisplayName("cases 3 and 4: the same method and value asks for confirmation and then registers both")
    void sameMethodAndValueNeedsConfirmation(String method) throws Exception {
        var lines = List.of(line(method, 100_000, "A1"), line(method, 100_000, "B2"));

        Answer first = payAll(false, lines);
        assertThat(first.code()).isEqualTo("DUPLICATE_PAYMENT_SUSPECTED");
        assertThat(first.body().get("amount").asLong()).isEqualTo(100_000);
        assertThat(first.body().get("method").asString()).isEqualTo(method);
        assertThat(first.body().has("previousPaidAt")).isFalse();
        assertThat(count("SELECT count(*) FROM payment")).isZero();

        assertThat(payAll(true, lines).status()).isEqualTo(201);
        assertThat(count("SELECT count(*) FROM payment_line")).isEqualTo(2);
    }

    @Test
    @DisplayName("the confirmation lists every suspected duplicate, earlier partial payments and lines of this charge")
    void everySuspectedDuplicateIsListed() throws Exception {
        Object target = AopTestUtils.getTargetObject(paymentService);
        Object previous = ReflectionTestUtils.getField(target, "partialEnabled");
        ReflectionTestUtils.setField(target, "partialEnabled", true);
        try {
            assertThat(submit("/payments", false, List.of(line("NEQUI", 30_000, "A1"))).status()).isEqualTo(201);
            var lines = List.of(line("NEQUI", 30_000, "B2"), line("NEQUI", 70_000, "C3"), line("NEQUI", 70_000, "D4"));

            Answer first = payAll(false, lines);

            assertThat(first.code()).isEqualTo("DUPLICATE_PAYMENT_SUSPECTED");
            JsonNode duplicates = first.body().get("duplicates");
            assertThat(duplicates).hasSize(2);
            assertThat(duplicates.get(0).get("amount").asLong()).isEqualTo(30_000);
            assertThat(duplicates.get(0).has("previousPaidAt")).isTrue();
            assertThat(duplicates.get(1).get("amount").asLong()).isEqualTo(70_000);
            assertThat(duplicates.get(1).get("lines").asInt()).isEqualTo(2);
            assertThat(payAll(true, lines).status()).isEqualTo(201);
        } finally {
            ReflectionTestUtils.setField(target, "partialEnabled", previous);
        }
    }

    @Test
    @DisplayName("cash goes in one line only")
    void cashIsASingleLine() throws Exception {
        Answer paid = payAll(true, List.of(line("CASH", 100_000, null), line("CASH", 100_000, null)));

        assertThat(paid.status()).isEqualTo(400);
        assertThat(paid.body().get("detail").asString()).isEqualTo(PaymentService.CASH_REPEATED);
        assertThat(count("SELECT count(*) FROM payment")).isZero();
    }

    @Test
    @DisplayName("up to ten lines per charge")
    void tenLinesAtMost() throws Exception {
        List<Map<String, Object>> lines = new ArrayList<>();
        for (int i = 0; i < 11; i++) {
            lines.add(line("NEQUI", i == 0 ? 190_000 : 1_000, "R" + i));
        }
        assertThat(payAll(true, lines).status()).isEqualTo(400);

        lines.remove(10);
        lines.set(0, line("NEQUI", 191_000, "R0"));
        assertThat(payAll(true, lines).status()).isEqualTo(201);
        assertThat(count("SELECT count(*) FROM payment_line")).isEqualTo(10);
    }

    @Test
    @DisplayName("case 7: a single method charge answers as before and needs no confirmation")
    void singleMethodIsUnchanged() throws Exception {
        Answer paid = payAll(false, List.of(line("NEQUI", 200_000, "A1")));

        assertThat(paid.status()).isEqualTo(201);
        assertThat(paid.body().get("lines")).hasSize(1);
    }

    @ParameterizedTest
    @ValueSource(booleans = { true, false })
    @DisplayName("case 8: partial payments keep working on and off, with repeated methods inside one payment")
    void partialPaymentsOnAndOff(boolean enabled) throws Exception {
        Object target = AopTestUtils.getTargetObject(paymentService);
        Object previous = ReflectionTestUtils.getField(target, "partialEnabled");
        ReflectionTestUtils.setField(target, "partialEnabled", enabled);
        try {
            Answer part = submit("/payments", false,
                    List.of(line("NEQUI", 30_000, "A1"), line("NEQUI", 20_000, "B2")));
            if (!enabled) {
                assertThat(part.code()).isEqualTo("PARTIAL_PAYMENTS_DISABLED");
                assertThat(payAll(true, TABLE_OF_FOUR).status()).isEqualTo(201);
                assertThat(count("SELECT count(*) FROM payment_line")).isEqualTo(4);
                return;
            }
            assertThat(part.status()).as(part.body().toString()).isEqualTo(201);
            Answer again = submit("/payments", true, List.of(line("NEQUI", 10_000, "b2")));
            assertThat(again.code()).isEqualTo("PAYMENT_REFERENCE_REPEATED");
            assertThat(payAll(false, List.of(line("NEQUI", 150_000, "C3"))).status()).isEqualTo(201);
        } finally {
            ReflectionTestUtils.setField(target, "partialEnabled", previous);
        }
    }

    @Test
    @DisplayName("the database itself refuses a second cash line in a payment")
    void databaseKeepsOneCashLine() throws Exception {
        assertThat(payAll(false, List.of(line("CASH", 200_000, null))).status()).isEqualTo(201);
        long payment = count("SELECT id FROM payment");

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO payment_line (payment_id, method_code, amount) VALUES (?, 'CASH', 1)", payment))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("uq_payment_line_cash");
    }
}
