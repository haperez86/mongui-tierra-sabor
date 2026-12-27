package co.mongui.gestion.payments.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.ResultActions;

import co.mongui.gestion.payments.application.PaymentService;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import tools.jackson.databind.JsonNode;

/**
 * Partial payments end to end against PostgreSQL: the numbered cases of {@code odd/tasks/cobro-por-partes.md}, on an
 * account of 640.000 (28 plates of 22.000 and one of 24.000).
 */
class PartialPaymentIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final String C = "/api/v1/corrections";
    private static final String CASH = "/api/v1/cash-sessions";

    @Autowired
    private PaymentService paymentService;

    private long plate;
    private long special;
    private long table;
    private long account;
    private long mainItem;
    private int keys;

    /** Status and parsed body of a call. */
    private record Answer(int status, JsonNode body) {
        String code() {
            return body.path("code").asString("");
        }
    }

    @BeforeEach
    void seed() throws Exception {
        jdbcTemplate.update("""
                INSERT INTO payment_method (code, name, active, is_cash, sort_order) VALUES
                ('CASH', 'Efectivo', true, true, 1), ('NEQUI', 'Nequi', true, false, 2)
                """);
        long category = ok(as("admin", post("/api/v1/categories"), Map.of("name", "Platos"))).get("id").asLong();
        plate = product("Bandeja", category, 22_000);
        special = product("Especial", category, 24_000);
        table = ok(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 8))).get("id").asLong();
        account = open(table);
        mainItem = send(account, plate, 28);
        deliver(mainItem);
        deliver(send(account, special, 1));
        openCash();
        requestClose(account);
    }

    // ---- helpers

    private long product(String name, long category, long price) throws Exception {
        return ok(as("admin", post("/api/v1/products"),
                Map.of("name", name, "categoryId", category, "price", price, "kind", "DISH"))).get("id").asLong();
    }

    private Answer call(String user, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request,
            Object body) throws Exception {
        return answer(as(user, request, body));
    }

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

    private long open(long tableId) throws Exception {
        return ok(as("laura", post(ACCOUNTS), Map.of("tableId", tableId))).get("id").asLong();
    }

    private long send(long accountId, long productId, int quantity) throws Exception {
        return ok(as("laura", post(ACCOUNTS + "/" + accountId + "/commands").header("Idempotency-Key", "c" + (++keys)),
                Map.of("items", List.of(Map.of("productId", productId, "quantity", quantity)))))
                .get("items").get(0).get("id").asLong();
    }

    private void deliver(long item) throws Exception {
        for (String[] step : new String[][] { { "jorge", "PENDING", "IN_PREPARATION" }, { "jorge", "IN_PREPARATION", "READY" },
                { "laura", "READY", "DELIVERED" } }) {
            ok(as(step[0], patch("/api/v1/items/" + item + "/status"), Map.of("from", step[1], "to", step[2])));
        }
    }

    private void requestClose(long accountId) throws Exception {
        ok(as("laura", post(ACCOUNTS + "/" + accountId + "/request-close"), null));
    }

    private void reopen(long accountId) throws Exception {
        ok(as("laura", post(ACCOUNTS + "/" + accountId + "/reopen"), null));
    }

    private long openCash() throws Exception {
        return ok(as("admin", post(CASH), Map.of("openingAmount", 100_000))).get("id").asLong();
    }

    private void closeCash() throws Exception {
        ok(as("admin", put(CASH + "/current/count"), Map.of("counts",
                List.of(Map.of("denomination", 100_000, "quantity", 1)))));
        ok(as("admin", post(CASH + "/current/close"), null));
    }

    private long version(long accountId) {
        return jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, accountId);
    }

    private String accountStatus(long accountId) {
        return jdbcTemplate.queryForObject("SELECT status FROM account WHERE id = ?", String.class, accountId);
    }

    private long count(String sql) {
        return jdbcTemplate.queryForObject(sql, Long.class);
    }

    private static Map<String, Object> nequi(long amount, String reference) {
        return Map.of("method", "NEQUI", "amount", amount, "reference", reference);
    }

    private static Map<String, Object> cash(long amount, long received) {
        return Map.of("method", "CASH", "amount", amount, "cashReceivedAmount", received);
    }

    private Map<String, Object> charge(long accountId, boolean confirm, List<Map<String, Object>> lines) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("expectedVersion", version(accountId));
        body.put("lines", lines);
        if (confirm) {
            body.put("confirmDuplicate", true);
        }
        return body;
    }

    private Answer abono(long accountId, Map<String, Object> line) throws Exception {
        return submit(accountId, "/payments", charge(accountId, false, List.of(line)), "a" + (++keys));
    }

    private Answer payAll(long accountId, Map<String, Object> line) throws Exception {
        return submit(accountId, "/payment", charge(accountId, false, List.of(line)), "p" + (++keys));
    }

    private Answer submit(long accountId, String path, Object body, String key) throws Exception {
        return call("camila", post(ACCOUNTS + "/" + accountId + path).header("Idempotency-Key", key), body);
    }

    private JsonNode statement(long accountId) throws Exception {
        return ok(as("camila", get(ACCOUNTS + "/" + accountId + "/payments"), null));
    }

    private Answer voidAbono(String user, long paymentId, long accountId) throws Exception {
        return call(user, post(C + "/payments/" + paymentId + "/void"),
                Map.of("expectedVersion", version(accountId), "reason", "Abono registrado por error"));
    }

    private Answer release(boolean force) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("expectedVersion", version(account));
        body.put("force", force);
        body.put("reason", "Los clientes se fueron");
        return call("admin", post("/api/v1/tables/" + table + "/release"), body);
    }

    private Answer removeItem(long item, long accountId) throws Exception {
        return call("admin", post(C + "/items/" + item + "/remove"),
                Map.of("expectedVersion", version(accountId), "restock", false, "reason", "Producto mal registrado"));
    }

    private long expectedCash() throws Exception {
        return ok(as("admin", get(CASH + "/current"), null)).get("expectedCash").asLong();
    }

    private JsonNode report() throws Exception {
        return ok(as("admin", get("/api/v1/reports/sales"), null));
    }

    private long units(JsonNode report, String product) {
        for (JsonNode p : report.get("topProducts")) {
            if (p.get("name").asString().equals(product)) {
                return p.get("units").asLong();
            }
        }
        return 0;
    }

    // ---- cases

    @Test
    @DisplayName("casos 1-5, 7-10: abonos, rechazo, plato nuevo, liberar, anular, caja y cierre")
    void mainFlow() throws Exception {
        Answer first = abono(account, nequi(100_000, "N-1")); // caso 1
        assertThat(first.status()).isEqualTo(201);
        assertThat(first.body().get("balance").asLong()).isEqualTo(540_000);
        assertThat(accountStatus(account)).isEqualTo("PAYMENT_REQUESTED");
        assertThat(call("laura", post(ACCOUNTS), Map.of("tableId", table)).code()).isEqualTo("TABLE_OCCUPIED");

        Answer second = abono(account, nequi(200_000, "N-2")); // caso 2
        assertThat(second.body().get("balance").asLong()).isEqualTo(340_000);

        long before = expectedCash();
        Answer third = abono(account, cash(40_000, 50_000)); // casos 3 y 10
        assertThat(third.body().get("balance").asLong()).isEqualTo(300_000);
        assertThat(third.body().get("lines").get(0).get("cashChange").asLong()).isEqualTo(10_000);
        assertThat(expectedCash() - before).isEqualTo(40_000);

        Answer over = abono(account, nequi(300_001, "N-3")); // caso 4
        assertThat(over.status()).isEqualTo(409);
        assertThat(over.code()).isEqualTo("PAYMENT_EXCEEDS_BALANCE");
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(3);

        reopen(account); // caso 5
        deliver(send(account, plate, 1));
        requestClose(account);
        JsonNode statement = statement(account);
        assertThat(statement.get("total").asLong()).isEqualTo(662_000);
        assertThat(statement.get("paid").asLong()).isEqualTo(340_000);
        assertThat(statement.get("balance").asLong()).isEqualTo(322_000);
        JsonNode listed = ok(as("camila", get(ACCOUNTS + "?status=PAYMENT_REQUESTED"), null)).get(0);
        assertThat(listed.get("balance").asLong()).isEqualTo(322_000);

        assertThat(release(false).code()).isEqualTo("ACCOUNT_HAS_PAYMENTS"); // caso 7
        assertThat(release(true).code()).isEqualTo("ACCOUNT_HAS_PAYMENTS");

        long secondId = second.body().get("paymentId").asLong(); // caso 8
        assertThat(voidAbono("camila", secondId, account).status()).isEqualTo(403);
        Answer voided = voidAbono("admin", secondId, account);
        assertThat(voided.status()).as(voided.body().toString()).isEqualTo(200);
        assertThat(voided.body().get("balance").asLong()).isEqualTo(522_000);
        assertThat(statement(account).get("balance").asLong()).isEqualTo(522_000);
        assertThat(count("SELECT count(*) FROM correction_audit WHERE kind = 'PARTIAL_PAYMENT_VOIDED'")).isEqualTo(1);
        assertThat(voidAbono("admin", secondId, account).code()).isEqualTo("PAYMENT_ALREADY_VOIDED");

        Answer last = payAll(account, nequi(522_000, "N-9")); // caso 9
        assertThat(last.status()).as(last.body().toString()).isEqualTo(201);
        assertThat(accountStatus(account)).isEqualTo("CLOSED");
        open(table);

        JsonNode receipt = ok(as("camila", get(ACCOUNTS + "/" + account + "/payment"), null));
        assertThat(receipt.get("total").asLong()).isEqualTo(662_000);
        assertThat(receipt.get("payments")).hasSize(3);
        assertThat(ok(as("admin", get(ACCOUNTS + "/" + account + "/payment"), null)).get("total").asLong())
                .isEqualTo(662_000);
        JsonNode single = ok(as("camila",
                get(ACCOUNTS + "/" + account + "/payments/" + first.body().get("paymentId").asLong()), null));
        assertThat(single.get("total").asLong()).isEqualTo(100_000);
        assertThat(single.get("balanceAfter").asLong()).isEqualTo(540_000);
    }

    @Test
    @DisplayName("caso 6: no se quita ni se cancela un plato si el total queda por debajo de lo abonado")
    void removalBelowPaidAmount() throws Exception {
        assertThat(abono(account, nequi(100_000, "N-1")).status()).isEqualTo(201);

        assertThat(removeItem(mainItem, account).code()).isEqualTo("BELOW_PAID_AMOUNT");

        reopen(account);
        long pending = send(account, plate, 1); // total 662.000
        assertThat(removeItem(mainItem, account).code()).isEqualTo("BELOW_PAID_AMOUNT"); // quedaría 46.000
        // Cancelar el pendiente deja 640.000, por encima de lo abonado: permitido.
        ok(as("laura", post("/api/v1/items/" + pending + "/cancel"), null));
        // Con 640.000 abonados casi por completo, cancelar un pendiente ya no se puede.
        long extra = send(account, plate, 1);
        requestClose(account);
        assertThat(abono(account, nequi(545_000, "N-2")).status()).isEqualTo(201); // abonado 645.000 de 662.000
        reopen(account);
        assertThat(call("laura", post("/api/v1/items/" + extra + "/cancel"), null).code())
                .isEqualTo("BELOW_PAID_AMOUNT");
    }

    @RepeatedTest(5)
    @DisplayName("caso 11: dos abonos simultáneos que juntos superan el saldo: solo entra uno")
    void concurrentPayments() throws Exception {
        List<Answer> answers = race(400_000, 400_000);

        assertThat(answers).extracting(Answer::status).containsExactlyInAnyOrder(201, 409);
        assertThat(count("SELECT coalesce(sum(total), 0) FROM payment")).isEqualTo(400_000);
    }

    /**
     * Aquí ni el saldo ni el disparador protegen: solo el bloqueo de la cuenta impide que el segundo cajero registre
     * sobre una versión que ya cambió.
     */
    @RepeatedTest(5)
    @DisplayName("dos abonos simultáneos que sí caben, con la misma versión: el segundo recibe STALE_ACCOUNT")
    void concurrentPaymentsThatFit() throws Exception {
        List<Answer> answers = race(100_000, 150_000);

        assertThat(answers).extracting(Answer::status).containsExactlyInAnyOrder(201, 409);
        assertThat(answers).extracting(Answer::code).contains("STALE_ACCOUNT");
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(1);
    }

    /** Dos abonos a la vez, ambos sobre la versión actual de la cuenta. */
    private List<Answer> race(long... amounts) throws Exception {
        long expected = version(account);
        String token = login("camila");
        var pool = Executors.newFixedThreadPool(amounts.length);
        var start = new CountDownLatch(1);
        List<Future<Answer>> futures = new ArrayList<>();
        for (int i = 0; i < amounts.length; i++) {
            Map<String, Object> body = Map.of("expectedVersion", expected, "lines", List.of(nequi(amounts[i], "R-" + i)));
            String key = "race-" + i;
            futures.add(pool.submit(() -> {
                start.await();
                return answer(withToken(token,
                        post(ACCOUNTS + "/" + account + "/payments").header("Idempotency-Key", key), body));
            }));
        }
        start.countDown();
        List<Answer> answers = new ArrayList<>();
        for (Future<Answer> future : futures) {
            answers.add(future.get(30, TimeUnit.SECONDS));
        }
        pool.shutdown();
        return answers;
    }

    @Test
    @DisplayName("caso 12: el reintento con la misma clave deja un solo abono")
    void replayRegistersOnce() throws Exception {
        Map<String, Object> body = charge(account, false, List.of(nequi(100_000, "N-1")));
        Answer first = submit(account, "/payments", body, "same-key");
        Answer again = submit(account, "/payments", body, "same-key");

        assertThat(first.status()).isEqualTo(201);
        assertThat(again.status()).isEqualTo(200);
        assertThat(again.body().get("paymentId").asLong()).isEqualTo(first.body().get("paymentId").asLong());
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(1);
    }

    @Test
    @DisplayName("caso 13: cobrar todo de una vez responde como antes y no necesita confirmación")
    void fullChargeIsUnchanged() throws Exception {
        Answer paid = payAll(account, cash(640_000, 700_000));

        assertThat(paid.status()).isEqualTo(201);
        assertThat(paid.body().get("total").asLong()).isEqualTo(640_000);
        assertThat(paid.body().get("account").get("status").asString()).isEqualTo("CLOSED");
        assertThat(paid.body().get("table").get("status").asString()).isEqualTo("FREE");
        JsonNode receipt = ok(as("camila", get(ACCOUNTS + "/" + account + "/payment"), null));
        assertThat(receipt.has("payments")).isFalse();
        assertThat(receipt.has("balanceAfter")).isFalse();
    }

    @Test
    @DisplayName("caso 15: con un plato sin entregar se puede abonar una parte, no cerrar")
    void undeliveredDishesOnlyBlockClosing() throws Exception {
        reopen(account);
        send(account, plate, 1);
        requestClose(account);

        assertThat(abono(account, nequi(100_000, "N-1")).status()).isEqualTo(201);
        assertThat(payAll(account, nequi(562_000, "N-2")).code()).isEqualTo("UNDELIVERED_ITEMS");
        assertThat(abono(account, nequi(562_000, "N-3")).code()).isEqualTo("UNDELIVERED_ITEMS");
        assertThat(accountStatus(account)).isEqualTo("PAYMENT_REQUESTED");
    }

    @Test
    @DisplayName("caso 16 y aviso de cierre: dos abonos en turnos distintos, cada caja suma solo el suyo")
    void eachShiftCountsItsOwnAbono() throws Exception {
        long firstShift = count("SELECT id FROM cash_session WHERE status = 'OPEN'");
        assertThat(abono(account, cash(40_000, 40_000)).status()).isEqualTo(201);
        JsonNode warning = ok(as("admin", get(CASH + "/current/open-balances"), null));
        assertThat(warning).hasSize(1);
        assertThat(warning.get(0).get("tableNumber").asInt()).isEqualTo(4);
        assertThat(warning.get(0).get("balance").asLong()).isEqualTo(600_000);
        closeCash();
        long secondShift = openCash();
        assertThat(abono(account, cash(70_000, 70_000)).status()).isEqualTo(201);

        assertThat(ok(as("admin", get(CASH + "/" + firstShift), null)).get("cashSales").asLong()).isEqualTo(40_000);
        assertThat(ok(as("admin", get(CASH + "/" + secondShift), null)).get("cashSales").asLong()).isEqualTo(70_000);
    }

    @Test
    @DisplayName("caso 17: cerrar con saldo no cobrado libera la mesa y va separado en informes")
    void writeOffFreesTheTable() throws Exception {
        Map<String, Object> body = Map.of("expectedVersion", version(account), "reason", "Los clientes se fueron");
        assertThat(call("admin", post(C + "/accounts/" + account + "/write-off"), body).code())
                .isEqualTo("NO_ACTIVE_PAYMENTS");
        assertThat(abono(account, cash(40_000, 40_000)).status()).isEqualTo(201);
        long cashBefore = expectedCash();
        Map<String, Object> now = Map.of("expectedVersion", version(account), "reason", "Los clientes se fueron");
        assertThat(call("camila", post(C + "/accounts/" + account + "/write-off"), now).status()).isEqualTo(403);

        Answer written = call("admin", post(C + "/accounts/" + account + "/write-off"), now);

        assertThat(written.status()).as(written.body().toString()).isEqualTo(200);
        assertThat(written.body().get("amount").asLong()).isEqualTo(600_000);
        assertThat(accountStatus(account)).isEqualTo("CANCELLED");
        open(table);
        assertThat(expectedCash()).isEqualTo(cashBefore);
        JsonNode report = report();
        assertThat(report.get("collected").asLong()).isEqualTo(40_000);
        assertThat(report.get("accounts").asLong()).isZero();
        assertThat(report.get("writtenOffAccounts").asLong()).isEqualTo(1);
        assertThat(report.get("writtenOffTotal").asLong()).isEqualTo(600_000);
        // Lo entregado sí se vendió, aunque no se haya cobrado entero.
        assertThat(units(report, "Bandeja")).isEqualTo(28);
        assertThat(units(report, "Especial")).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM correction_audit WHERE kind = 'BALANCE_WRITTEN_OFF'")).isEqualTo(1);
    }

    private Answer writeOff(long accountId) throws Exception {
        return call("admin", post(C + "/accounts/" + accountId + "/write-off"),
                Map.of("expectedVersion", version(accountId), "reason", "Los clientes se fueron"));
    }

    /** Sopa de venta con inventario: 1 unidad por plato, 100 en existencia. */
    private long[] stockedPlate() throws Exception {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("name", "Gaseosa");
        item.put("itemType", "BEVERAGE");
        item.put("unitType", "UNIT");
        item.put("unit", "unidad");
        item.put("minStock", 0);
        item.put("minStockUnit", "UNIT");
        long stock = ok(as("admin", post("/api/v1/inventory/items"), item)).get("id").asLong();
        ok(as("admin", post("/api/v1/inventory/items/" + stock + "/movements"), Map.of("type", "ENTRY", "quantity", 100,
                "unit", "UNIT", "reasonCode", "OTHER", "reason", "Stock inicial")));
        long category = count("SELECT min(id) FROM category");
        long drink = product("Gaseosa", category, 5_000);
        ok(as("admin", put("/api/v1/inventory/product-links/" + drink),
                Map.of("inventoryItemId", stock, "unitsPerSale", 1)));
        return new long[] { drink, stock };
    }

    private long onHand(long stock) {
        return count("SELECT quantity_on_hand::bigint FROM inventory_item WHERE id = " + stock);
    }

    @Test
    @DisplayName("A: saldo no cobrado = entregado − abonos; lo no entregado se cancela y vuelve al inventario")
    void writeOffCountsOnlyDeliveredDishes() throws Exception {
        long[] drink = stockedPlate();
        reopen(account);
        send(account, drink[0], 3); // 15.000 sin entregar
        requestClose(account);
        assertThat(onHand(drink[1])).isEqualTo(97);
        assertThat(abono(account, cash(40_000, 40_000)).status()).isEqualTo(201);

        Answer written = writeOff(account);

        assertThat(written.status()).as(written.body().toString()).isEqualTo(200);
        assertThat(written.body().get("amount").asLong()).isEqualTo(600_000); // 640.000 entregado − 40.000
        assertThat(written.body().get("accountStatus").asString()).isEqualTo("CANCELLED");
        assertThat(written.body().get("cancelledItems").asInt()).isEqualTo(1);
        assertThat(onHand(drink[1])).isEqualTo(100);
        assertThat(report().get("writtenOffTotal").asLong()).isEqualTo(600_000);
    }

    @Test
    @DisplayName("A: si los abonos cubren justo lo entregado la cuenta queda cobrada, sin pérdida")
    void writeOffOfZeroClosesAsPaid() throws Exception {
        reopen(account);
        send(account, plate, 1); // 22.000 sin entregar
        requestClose(account);
        assertThat(abono(account, cash(640_000, 640_000)).status()).isEqualTo(201);

        Answer written = writeOff(account);

        assertThat(written.status()).as(written.body().toString()).isEqualTo(200);
        assertThat(written.body().get("amount").asLong()).isZero();
        assertThat(accountStatus(account)).isEqualTo("CLOSED");
        JsonNode report = report();
        assertThat(report.get("accounts").asLong()).isEqualTo(1);
        assertThat(report.get("averageTicket").asLong()).isEqualTo(640_000);
        assertThat(report.get("writtenOffAccounts").asLong()).isZero();
        assertThat(units(report, "Bandeja")).isEqualTo(28);
        open(table);
    }

    @Test
    @DisplayName("A: si se abonó comida que no salió se rechaza con la diferencia y no cambia nada")
    void writeOffBelowPaymentsChangesNothing() throws Exception {
        long[] drink = stockedPlate();
        reopen(account);
        long pending = send(account, drink[0], 3);
        requestClose(account);
        assertThat(abono(account, cash(650_000, 650_000)).status()).isEqualTo(201); // 10.000 sobre lo entregado
        long versionBefore = version(account);

        Answer rejected = writeOff(account);

        assertThat(rejected.status()).isEqualTo(409);
        assertThat(rejected.code()).isEqualTo("PAID_EXCEEDS_DELIVERED");
        assertThat(rejected.body().get("difference").asLong()).isEqualTo(10_000);
        assertThat(rejected.body().get("delivered").asLong()).isEqualTo(640_000);
        assertThat(accountStatus(account)).isEqualTo("PAYMENT_REQUESTED");
        assertThat(version(account)).isEqualTo(versionBefore);
        assertThat(onHand(drink[1])).isEqualTo(97);
        assertThat(count("SELECT count(*) FROM command_item WHERE id = " + pending + " AND status <> 'CANCELLED'"))
                .isEqualTo(1);
        assertThat(count("SELECT count(*) FROM correction_audit WHERE kind = 'BALANCE_WRITTEN_OFF'")).isZero();
    }

    @Test
    @DisplayName("B: cantidad 2 con adicional con precio: «Cobrar todo» y abono, con el interruptor apagado y encendido")
    void pricedOptionWithQuantityTwo() throws Exception {
        long category = count("SELECT min(id) FROM category");
        long group = ok(as("admin", post("/api/v1/option-groups"),
                Map.of("name", "Extras", "required", false, "multiple", true))).get("id").asLong();
        long extra = ok(as("admin", post("/api/v1/option-groups/" + group + "/choices"),
                Map.of("name", "Queso", "extraPrice", 3_000))).get("choices").get(0).get("id").asLong();
        long burger = ok(as("admin", post("/api/v1/products"), Map.of("name", "Hamburguesa", "categoryId", category,
                "price", 20_000, "kind", "DISH", "optionGroupIds", List.of(group)))).get("id").asLong();
        Object target = AopTestUtils.getUltimateTargetObject(paymentService);
        int number = 10;
        try {
            for (boolean enabled : new boolean[] { false, true }) {
                ReflectionTestUtils.setField(target, "partialEnabled", enabled);
                for (boolean partial : new boolean[] { false, true }) {
                    long id = open(ok(as("admin", post("/api/v1/tables"), Map.of("number", ++number, "capacity", 2)))
                            .get("id").asLong());
                    deliver(ok(as("laura", post(ACCOUNTS + "/" + id + "/commands").header("Idempotency-Key", "o" + number),
                            Map.of("items", List.of(Map.of("productId", burger, "quantity", 2, "optionIds",
                                    List.of(extra)))))).get("items").get(0).get("id").asLong());
                    requestClose(id);
                    long total = ok(as("camila", get(ACCOUNTS + "/" + id), null)).get("total").asLong();
                    assertThat(total).isEqualTo(46_000); // (20.000 + 3.000) × 2
                    assertThat(count("SELECT sum(quantity * unit_price) FROM command_item WHERE account_id = " + id))
                            .isEqualTo(total);

                    if (partial && enabled) {
                        assertThat(abono(id, cash(10_000, 10_000)).status()).isEqualTo(201);
                        assertThat(payAll(id, nequi(36_000, "B-" + number)).status()).isEqualTo(201);
                    } else if (partial) {
                        assertThat(abono(id, cash(10_000, 10_000)).code()).isEqualTo("PARTIAL_PAYMENTS_DISABLED");
                        continue;
                    } else {
                        assertThat(payAll(id, cash(46_000, 50_000)).status()).isEqualTo(201);
                    }
                    assertThat(accountStatus(id)).isEqualTo("CLOSED");
                    assertThat(count("SELECT sum(total) FROM payment WHERE account_id = " + id)).isEqualTo(46_000);
                }
            }
        } finally {
            ReflectionTestUtils.setField(target, "partialEnabled", true);
        }
    }

    @Test
    @DisplayName("C: sin entregar → solicitar cierre → abonar → reabrir → agregar → entregar → solicitar → pagar saldo")
    void closeRequestedWithUndeliveredDishes() throws Exception {
        long id = open(ok(as("admin", post("/api/v1/tables"), Map.of("number", 9, "capacity", 2))).get("id").asLong());
        long first = send(id, plate, 2);
        requestClose(id);
        assertThat(abono(id, cash(10_000, 10_000)).status()).isEqualTo(201);
        reopen(id);
        long second = send(id, special, 1);
        deliver(first);
        deliver(second);
        requestClose(id);
        assertThat(payAll(id, nequi(58_000, "C-1")).status()).isEqualTo(201); // 44.000 + 24.000 − 10.000
        assertThat(accountStatus(id)).isEqualTo("CLOSED");
    }

    @Test
    @DisplayName("caso 18: referencia repetida rechazada; mismo medio y valor pide confirmación")
    void duplicatedPayments() throws Exception {
        assertThat(abono(account, nequi(100_000, "N-1")).status()).isEqualTo(201);

        assertThat(abono(account, nequi(50_000, "n-1")).code()).isEqualTo("PAYMENT_REFERENCE_REPEATED");
        Answer suspected = abono(account, nequi(100_000, "N-2"));
        assertThat(suspected.code()).isEqualTo("DUPLICATE_PAYMENT_SUSPECTED");
        assertThat(suspected.body().get("amount").asLong()).isEqualTo(100_000);
        assertThat(suspected.body().get("previousPaidAt").asString()).isNotBlank();
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(1);

        Answer confirmed = submit(account, "/payments", charge(account, true, List.of(nequi(100_000, "N-2"))), "ok");
        assertThat(confirmed.status()).isEqualTo(201);
        Answer repeated = submit(account, "/payments", charge(account, true, List.of(nequi(70_000, "N-2"))), "no");
        assertThat(repeated.code()).isEqualTo("PAYMENT_REFERENCE_REPEATED");
    }

    @Test
    @DisplayName("caso 19: anular una cuenta con un abono en caja cerrada no anula ninguno")
    void voidAccountNeedsEveryCashOpen() throws Exception {
        assertThat(abono(account, nequi(100_000, "N-1")).status()).isEqualTo(201);
        closeCash();
        openCash();
        assertThat(payAll(account, nequi(540_000, "N-2")).status()).isEqualTo(201);

        Answer voided = call("admin", post(C + "/accounts/" + account + "/void"),
                Map.of("expectedVersion", version(account), "restock", false, "reason", "Cobro de práctica"));

        assertThat(voided.code()).isEqualTo("CASH_SESSION_CLOSED");
        assertThat(accountStatus(account)).isEqualTo("CLOSED");
        assertThat(count("SELECT count(*) FROM payment WHERE status = 'ACTIVE'")).isEqualTo(2);
    }

    @Test
    @DisplayName("anular una cuenta cobrada anula todos sus abonos; un abono suelto de cuenta cerrada no se anula")
    void voidAccountVoidsEveryAbono() throws Exception {
        long first = abono(account, nequi(100_000, "N-1")).body().get("paymentId").asLong();
        assertThat(payAll(account, nequi(540_000, "N-2")).status()).isEqualTo(201);
        assertThat(voidAbono("admin", first, account).code()).isEqualTo("ACCOUNT_NOT_OPEN");
        JsonNode paid = ok(as("admin", get(C + "/paid-accounts"), null));
        assertThat(paid).hasSize(1);
        assertThat(paid.get(0).get("total").asLong()).isEqualTo(640_000);

        Answer voided = call("admin", post(C + "/accounts/" + account + "/void"),
                Map.of("expectedVersion", version(account), "restock", false, "reason", "Cobro de práctica"));

        assertThat(voided.status()).as(voided.body().toString()).isEqualTo(200);
        assertThat(voided.body().get("total").asLong()).isEqualTo(640_000);
        assertThat(count("SELECT count(*) FROM payment WHERE status = 'ACTIVE'")).isZero();
    }

    @Test
    @DisplayName("comprobantes: total de la cuenta, abonos anteriores y este pago")
    void receiptsSayWhatWasPaidBefore() throws Exception {
        abono(account, nequi(140_000, "N-1"));
        long second = abono(account, nequi(200_000, "N-2")).body().get("paymentId").asLong();
        assertThat(payAll(account, nequi(300_000, "N-3")).status()).isEqualTo(201);

        JsonNode part = ok(as("admin", get("/api/v1/accounts/" + account + "/payments/" + second), null));
        assertThat(part.get("accountTotal").asLong()).isEqualTo(640_000);
        assertThat(part.get("paidBefore").asLong()).isEqualTo(140_000);
        assertThat(part.get("balanceAfter").asLong()).isEqualTo(300_000);

        JsonNode end = ok(as("admin", get("/api/v1/accounts/" + account + "/payment"), null));
        assertThat(end.get("accountTotal").asLong()).isEqualTo(640_000);
        assertThat(end.get("paidBefore").asLong()).isEqualTo(340_000);
    }

    @Test
    @DisplayName("el comprobante de una cuenta anulada no incluye abonos anulados antes")
    void voidedAccountReceiptSkipsEarlierVoidedAbonos() throws Exception {
        long wrong = abono(account, nequi(100_000, "N-1")).body().get("paymentId").asLong();
        assertThat(voidAbono("admin", wrong, account).status()).isEqualTo(200);
        assertThat(as("admin", get("/api/v1/accounts/" + account + "/payments/" + wrong), null)
                .andReturn().getResponse().getStatus()).isEqualTo(404);
        assertThat(payAll(account, nequi(640_000, "N-2")).status()).isEqualTo(201);
        Answer voided = call("admin", post(C + "/accounts/" + account + "/void"),
                Map.of("expectedVersion", version(account), "restock", false, "reason", "Cobro de práctica"));
        assertThat(voided.status()).as(voided.body().toString()).isEqualTo(200);

        JsonNode receipt = ok(as("admin", get("/api/v1/accounts/" + account + "/payment"), null));

        assertThat(receipt.get("total").asLong()).isEqualTo(640_000);
        assertThat(receipt.get("lines")).hasSize(1);
    }

    @Test
    @DisplayName("caso 20 y D5: producto contado una vez; el ticket promedio ignora abonos de cuentas abiertas")
    void reportsCountClosedAccountsOnce() throws Exception {
        abono(account, nequi(100_000, "N-1"));
        abono(account, nequi(200_000, "N-2"));
        assertThat(payAll(account, nequi(340_000, "N-3")).status()).isEqualTo(201);
        long other = open(ok(as("admin", post("/api/v1/tables"), Map.of("number", 6, "capacity", 2))).get("id").asLong());
        deliver(send(other, plate, 2));
        requestClose(other);
        assertThat(abono(other, nequi(10_000, "N-4")).status()).isEqualTo(201);

        JsonNode report = report();

        assertThat(units(report, "Bandeja")).isEqualTo(28);
        assertThat(units(report, "Especial")).isEqualTo(1);
        assertThat(report.get("collected").asLong()).isEqualTo(650_000);
        assertThat(report.get("accounts").asLong()).isEqualTo(1);
        assertThat(report.get("averageTicket").asLong()).isEqualTo(640_000);
    }

    @Test
    @DisplayName("caso 21: interruptor apagado: no hay abonos parciales, «Cobrar todo» y terminar una cuenta funcionan")
    void switchedOff() throws Exception {
        assertThat(abono(account, nequi(100_000, "N-1")).status()).isEqualTo(201);
        Object target = AopTestUtils.getUltimateTargetObject(paymentService);
        ReflectionTestUtils.setField(target, "partialEnabled", false);
        try {
            assertThat(statement(account).get("partialEnabled").asBoolean()).isFalse();
            assertThat(abono(account, nequi(50_000, "N-2")).code()).isEqualTo("PARTIAL_PAYMENTS_DISABLED");
            assertThat(payAll(account, nequi(540_000, "N-3")).status()).isEqualTo(201);
            assertThat(accountStatus(account)).isEqualTo("CLOSED");
        } finally {
            ReflectionTestUtils.setField(target, "partialEnabled", true);
        }
    }

    @Test
    @DisplayName("D2: si los abonos ya cubren el total, el cajero confirma con «Cerrar cuenta» sin cobrar")
    void closeSettled() throws Exception {
        long extra;
        reopen(account);
        extra = send(account, plate, 1);
        deliver(extra);
        requestClose(account);
        assertThat(abono(account, nequi(640_000, "N-1")).status()).isEqualTo(201); // saldo 22.000
        Map<String, Object> close = Map.of("expectedVersion", version(account));
        assertThat(call("camila", post(ACCOUNTS + "/" + account + "/close-settled"), close).code())
                .isEqualTo("BALANCE_PENDING");
        assertThat(removeItem(extra, account).status()).isEqualTo(200);
        assertThat(payAll(account, nequi(1, "N-2")).code()).isEqualTo("BALANCE_SETTLED");

        Answer closed = call("camila", post(ACCOUNTS + "/" + account + "/close-settled"),
                Map.of("expectedVersion", version(account)));

        assertThat(closed.status()).as(closed.body().toString()).isEqualTo(200);
        assertThat(accountStatus(account)).isEqualTo("CLOSED");
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(1);
        open(table);
    }
}
