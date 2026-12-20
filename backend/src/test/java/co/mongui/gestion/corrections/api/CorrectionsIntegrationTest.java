package co.mongui.gestion.corrections.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.ResultActions;

import co.mongui.gestion.corrections.application.DatabaseBackup;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;
import tools.jackson.databind.JsonNode;

/**
 * Módulo Correcciones de punta a punta contra PostgreSQL: quitar producto, anular cobro, anular caja y reiniciar datos.
 * Cada función: caso feliz, rol no admin (403), versión vieja (409) y sus bloqueos. Verifica además que informes, caja y
 * ocupación ignoren lo anulado y que el inventario cuadre. El respaldo ({@code pg_dump}) se reemplaza por un doble.
 */
class CorrectionsIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final String C = "/api/v1/corrections";
    private static final String CASH = "/api/v1/cash-sessions";

    @MockitoBean
    private DatabaseBackup backup;

    private long papa;
    private long dish;
    private long table;
    private long account;
    private int keySeq;

    @BeforeEach
    void seed() throws Exception {
        jdbcTemplate.update("""
                INSERT INTO payment_method (code, name, active, is_cash, sort_order) VALUES
                ('CASH', 'Efectivo', true, true, 1), ('NEQUI', 'Nequi', true, false, 2)
                """);
        users.create("pedro", "Pedro Mesero", "pedro123", Role.WAITER);
        long category = idOf(as("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        papa = idOf(as("admin", post("/api/v1/inventory/items"), inventoryItem("Papa")));
        entry(papa, 1000);
        dish = idOf(as("admin", post("/api/v1/products"), product("Papas fritas", category, 8000)));
        as("admin", put("/api/v1/inventory/product-links/" + dish), Map.of("inventoryItemId", papa, "unitsPerSale", 100))
                .andExpect(status().isOk());
        table = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 4)));
        account = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", table)));
        when(backup.backup()).thenReturn(Path.of("mongui_reset_test.dump"));
    }

    // ---- helpers

    private static Map<String, Object> inventoryItem(String name) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("itemType", "INGREDIENT");
        body.put("unitType", "GRAM");
        body.put("unit", "g");
        body.put("minStock", 0);
        body.put("minStockUnit", "G");
        return body;
    }

    private static Map<String, Object> product(String name, long categoryId, long price) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("categoryId", categoryId);
        body.put("price", price);
        body.put("kind", "DISH");
        return body;
    }

    private void entry(long item, int quantity) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "ENTRY");
        body.put("quantity", quantity);
        body.put("unit", "G");
        body.put("reasonCode", "OTHER");
        body.put("reason", "Stock inicial");
        as("admin", post("/api/v1/inventory/items/" + item + "/movements"), body).andExpect(status().isCreated());
    }

    private long idOf(ResultActions result) throws Exception {
        return json.readTree(result.andExpect(status().is2xxSuccessful()).andReturn().getResponse()
                .getContentAsString()).get("id").asLong();
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    /** Envía una comanda con {@code quantity} papas fritas a la cuenta y devuelve el id del plato. */
    private long send(long accountId, int quantity) throws Exception {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", dish);
        line.put("quantity", quantity);
        return json.readTree(as("laura", post(ACCOUNTS + "/" + accountId + "/commands")
                .header("Idempotency-Key", "k" + (++keySeq)), Map.of("items", List.of(line)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString())
                .get("items").get(0).get("id").asLong();
    }

    private void move(long item, String from, String to, String user) throws Exception {
        as(user, patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to)).andExpect(status().isOk());
    }

    private void deliver(long item) throws Exception {
        move(item, "PENDING", "IN_PREPARATION", "jorge");
        move(item, "IN_PREPARATION", "READY", "jorge");
        move(item, "READY", "DELIVERED", "laura");
    }

    private long version(long accountId) {
        return jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, accountId);
    }

    private String accountStatus(long accountId) {
        return jdbcTemplate.queryForObject("SELECT status FROM account WHERE id = ?", String.class, accountId);
    }

    private long onHand() {
        return jdbcTemplate.queryForObject("SELECT quantity_on_hand FROM inventory_item WHERE id = ?", Long.class, papa);
    }

    private long count(String sql) {
        return jdbcTemplate.queryForObject(sql, Long.class);
    }

    private long openCash(long opening) throws Exception {
        return idOf(as("admin", post(CASH), Map.of("openingAmount", opening)));
    }

    private long sessionVersion(long id) {
        return jdbcTemplate.queryForObject("SELECT version FROM cash_session WHERE id = ?", Long.class, id);
    }

    /** Pide el cierre y cobra la cuenta en efectivo con la caja abierta. */
    private void pay(long accountId, long total) throws Exception {
        as("laura", post(ACCOUNTS + "/" + accountId + "/request-close"), null).andExpect(status().isOk());
        Map<String, Object> pay = Map.of("expectedVersion", version(accountId),
                "lines", List.of(Map.of("method", "CASH", "amount", total)));
        as("camila", post(ACCOUNTS + "/" + accountId + "/payment").header("Idempotency-Key", "p" + (++keySeq)), pay)
                .andExpect(status().is2xxSuccessful());
    }

    /** Una cuenta cobrada de 16.000 (2 papas, entregadas) en la caja abierta; devuelve su id. */
    private long paidAccount() throws Exception {
        long item = send(account, 2);
        deliver(item);
        pay(account, 16_000);
        return account;
    }

    /** Una segunda cuenta cobrada (mesa 6) con una papa entregada. */
    private long paidAccount2() throws Exception {
        long t = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 6, "capacity", 2)));
        long a = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", t)));
        long item = send(a, 1);
        deliver(item);
        pay(a, 8_000);
        return a;
    }

    private Map<String, Object> removal(long accountId, boolean restock, String reason) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("expectedVersion", version(accountId));
        body.put("restock", restock);
        body.put("reason", reason);
        return body;
    }

    private Map<String, Object> voidBody(long expectedVersion, boolean restock, String reason) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("expectedVersion", expectedVersion);
        body.put("restock", restock);
        body.put("reason", reason);
        return body;
    }

    private long auditCount(String kind) {
        return count("SELECT count(*) FROM correction_audit WHERE kind = '" + kind + "'");
    }

    // ---- quitar producto de una comanda

    @Test
    @DisplayName("quitar un plato pendiente con 'devolver al inventario': queda CANCELLED, repone con SALE_REVERSAL y audita")
    void removeItemRestocks() throws Exception {
        long item = send(account, 2);
        assertThat(onHand()).isEqualTo(800);
        long before = version(account);

        as("admin", post(C + "/items/" + item + "/remove"), removal(account, true, "Cargado por error"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.restocked").value(true))
                .andExpect(jsonPath("$.accountTotal").value(0));

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM command_item WHERE id = ?", String.class, item))
                .isEqualTo("CANCELLED");
        assertThat(onHand()).isEqualTo(1000);
        assertThat(count("SELECT count(*) FROM inventory_movement WHERE type = 'SALE_REVERSAL' AND command_item_id = " + item))
                .isEqualTo(1);
        assertThat(version(account)).isEqualTo(before + 1);
        JsonNode audit = body(as("admin", get(C + "/audit").param("kind", "ITEM_REMOVED"), null).andExpect(status().isOk()));
        assertThat(audit.get("totalElements").asLong()).isEqualTo(1);
        assertThat(audit.get("content").get(0).get("reason").asString()).isEqualTo("Cargado por error");
        assertThat(audit.get("content").get(0).get("before").get("itemStatus").asString()).isEqualTo("PENDING");
        assertThat(audit.get("content").get(0).get("after").get("restocked").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("quitar un plato ENTREGADO sin devolver: no toca el stock y la comanda sin platos activos desaparece de la cuenta")
    void removeDeliveredItemKeepsStockAndHidesEmptyCommand() throws Exception {
        long item = send(account, 1);
        deliver(item);
        assertThat(body(as("laura", get(ACCOUNTS + "/" + account), null)).get("commands")).hasSize(1);

        as("admin", post(C + "/items/" + item + "/remove"), removal(account, false, "Tinto cargado por error"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.restocked").value(false));

        assertThat(onHand()).isEqualTo(900);
        assertThat(count("SELECT count(*) FROM inventory_movement WHERE type = 'SALE_REVERSAL'")).isZero();
        assertThat(body(as("laura", get(ACCOUNTS + "/" + account), null)).get("commands")).isEmpty();
    }

    @Test
    @DisplayName("'devolver' viene marcado solo si el plato no estaba listo; una cuenta con cierre solicitado también admite quitar")
    void restockDefaultAndPaymentRequested() throws Exception {
        long pending = send(account, 1);
        long delivered = send(account, 1);
        deliver(delivered);
        deliver(pending);
        as("laura", post(ACCOUNTS + "/" + account + "/request-close"), null).andExpect(status().isOk());

        JsonNode items = body(as("admin", get(C + "/open-accounts"), null).andExpect(status().isOk())).get(0).get("items");
        assertThat(items).hasSize(2);
        for (JsonNode i : items) {
            assertThat(i.get("restockDefault").asBoolean()).isFalse(); // ambos entregados
            assertThat(i.get("stockDeducted").asBoolean()).isTrue();
        }
        as("admin", post(C + "/items/" + delivered + "/remove"), removal(account, false, "Error de carga")).andExpect(status().isOk());
        assertThat(accountStatus(account)).isEqualTo("PAYMENT_REQUESTED");
    }

    @Test
    @DisplayName("'devolver' viene marcado por defecto para un plato pendiente con descuento")
    void restockDefaultForPendingItem() throws Exception {
        long pending = send(account, 1);
        JsonNode item = body(as("admin", get(C + "/open-accounts"), null).andExpect(status().isOk()))
                .get(0).get("items").get(0);
        assertThat(item.get("itemId").asLong()).isEqualTo(pending);
        assertThat(item.get("restockDefault").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("quitar plato: 403 a los demás roles, 409 con versión vieja, 409 ya cancelado, 409 en cuenta cobrada y 400 sin motivo")
    void removeItemGuards() throws Exception {
        long item = send(account, 1);
        for (String user : List.of("laura", "camila", "jorge")) {
            as(user, post(C + "/items/" + item + "/remove"), removal(account, true, "Motivo de prueba")).andExpect(status().isForbidden());
        }
        anonymous(post(C + "/items/" + item + "/remove"), removal(account, true, "Motivo de prueba")).andExpect(status().isUnauthorized());
        as("admin", post(C + "/items/" + item + "/remove"), removal(account, true, "  ")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        Map<String, Object> stale = removal(account, true, "Error de digitación");
        stale.put("expectedVersion", version(account) - 1);
        as("admin", post(C + "/items/" + item + "/remove"), stale).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_ACCOUNT"));
        assertThat(onHand()).isEqualTo(900);

        as("admin", post(C + "/items/" + item + "/remove"), removal(account, true, "Error de digitación")).andExpect(status().isOk());
        as("admin", post(C + "/items/" + item + "/remove"), removal(account, true, "Otra vez por error")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ITEM_ALREADY_CANCELLED"));

        openCash(0);
        long paid = paidAccount2();
        long paidItem = jdbcTemplate.queryForObject("SELECT id FROM command_item WHERE account_id = ?", Long.class, paid);
        as("admin", post(C + "/items/" + paidItem + "/remove"), removal(paid, true, "Error de digitación")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_REMOVABLE"));
        assertThat(auditCount("ITEM_REMOVED")).isEqualTo(1);
    }

    // ---- anular cuenta cobrada

    @Test
    @DisplayName("anular un cobro: cuenta y pago VOIDED; efectivo esperado, informes y ocupación lo ignoran y la mesa queda libre")
    void voidPaidAccount() throws Exception {
        openCash(30_000);
        long paid = paidAccount();
        assertThat(body(as("admin", get(CASH + "/current"), null)).get("expectedCash").asLong()).isEqualTo(46_000);
        assertThat(body(as("admin", get("/api/v1/reports/sales"), null)).get("collected").asLong()).isEqualTo(16_000);

        as("admin", post(C + "/accounts/" + paid + "/void"), voidBody(version(paid), false, "Pedido de práctica"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(16_000));

        assertThat(accountStatus(paid)).isEqualTo("VOIDED");
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM payment WHERE account_id = ?", String.class, paid))
                .isEqualTo("VOIDED");
        assertThat(body(as("admin", get(CASH + "/current"), null)).get("expectedCash").asLong()).isEqualTo(30_000);
        JsonNode report = body(as("admin", get("/api/v1/reports/sales"), null));
        assertThat(report.get("collected").asLong()).isZero();
        assertThat(report.get("accounts").asLong()).isZero();
        assertThat(count("SELECT count(*) FROM payment WHERE account_id = " + paid)).isEqualTo(1); // no se borra
        as("laura", post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isCreated()); // mesa libre
        assertThat(body(as("admin", get(C + "/paid-accounts"), null))).isEmpty();
        assertThat(auditCount("ACCOUNT_VOIDED")).isEqualTo(1);
    }

    @Test
    @DisplayName("anular un cobro con 'reponer stock' escribe SALE_REVERSAL y las existencias vuelven")
    void voidPaidAccountRestock() throws Exception {
        openCash(0);
        long paid = paidAccount();
        assertThat(onHand()).isEqualTo(800);
        as("admin", post(C + "/accounts/" + paid + "/void"), voidBody(version(paid), true, "Práctica de capacitación"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.restockedItems").value(1));
        assertThat(onHand()).isEqualTo(1000);
        assertThat(count("SELECT count(*) FROM inventory_movement WHERE type = 'SALE_REVERSAL'")).isEqualTo(1);
    }

    @Test
    @DisplayName("anular cobro: 403 a los demás, 409 con versión vieja, 409 si no está cobrada y 409 con la caja ya cerrada")
    void voidAccountGuards() throws Exception {
        openCash(0);
        long paid = paidAccount();
        for (String user : List.of("laura", "camila", "jorge")) {
            as(user, post(C + "/accounts/" + paid + "/void"), voidBody(version(paid), false, "Motivo de prueba")).andExpect(status().isForbidden());
        }
        as("admin", post(C + "/accounts/" + paid + "/void"), voidBody(version(paid) - 1, false, "Motivo de prueba"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_ACCOUNT"));
        long otherTable = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 9, "capacity", 2)));
        long open = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", otherTable)));
        as("admin", post(C + "/accounts/" + open + "/void"), voidBody(version(open), false, "Motivo de prueba"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_NOT_PAID"));

        // Cierra la caja: el cobro ya no se puede anular y el listado lo dice.
        as("admin", put(CASH + "/current/count"), Map.of("counts", List.of(Map.of("denomination", 50_000, "quantity", 0))))
                .andExpect(status().isOk());
        as("admin", post(CASH + "/current/close"), null).andExpect(status().isOk());
        as("admin", post(C + "/accounts/" + paid + "/void"), voidBody(version(paid), false, "Motivo de prueba"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CASH_SESSION_CLOSED"));
        JsonNode row = body(as("admin", get(C + "/paid-accounts"), null)).get(0);
        assertThat(row.get("voidable").asBoolean()).isFalse();
        assertThat(row.get("blockedReason").asString()).contains("caja ya cerrada");
        assertThat(accountStatus(paid)).isEqualTo("CLOSED");
        assertThat(auditCount("ACCOUNT_VOIDED")).isZero();
    }

    // ---- anular caja

    @Test
    @DisplayName("anular una caja sin cobros: queda VOIDED con sus movimientos anulados y se puede abrir una nueva")
    void voidCashSession() throws Exception {
        long session = openCash(30_000);
        as("admin", post(CASH + "/current/movements").header("Idempotency-Key", "m1"),
                Map.of("type", "IN", "amount", 120_000, "reason", "Entrada por error")).andExpect(status().isCreated());
        long version = sessionVersion(session);

        as("admin", post(C + "/cash-sessions/" + session + "/void"),
                Map.of("expectedVersion", version, "reason", "Caja abierta por error"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.voidedMovements").value(1));

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM cash_session WHERE id = ?", String.class, session))
                .isEqualTo("VOIDED");
        assertThat(count("SELECT count(*) FROM cash_movement WHERE voided_at IS NOT NULL")).isEqualTo(1);
        as("admin", get(CASH + "/current"), null).andExpect(status().isNotFound());
        assertThat(openCash(5_000)).isNotEqualTo(session);
        assertThat(auditCount("CASH_SESSION_VOIDED")).isEqualTo(1);
    }

    @Test
    @DisplayName("anular caja con versión vieja: 409 STALE_CASH_SESSION y no cambia nada (ni la caja, ni sus movimientos, ni la auditoría)")
    void voidCashWithStaleVersionChangesNothing() throws Exception {
        long session = openCash(30_000);
        as("admin", post(CASH + "/current/movements").header("Idempotency-Key", "m1"),
                Map.of("type", "IN", "amount", 120_000, "reason", "Entrada de prueba")).andExpect(status().isCreated());
        long version = sessionVersion(session);

        as("admin", post(C + "/cash-sessions/" + session + "/void"), Map.of("expectedVersion", version - 1, "reason", "Caja abierta por error"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_CASH_SESSION"));

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM cash_session WHERE id = ?", String.class, session)).isEqualTo("OPEN");
        assertThat(sessionVersion(session)).isEqualTo(version);
        assertThat(count("SELECT count(*) FROM cash_movement WHERE voided_at IS NOT NULL")).isZero();
        assertThat(auditCount("CASH_SESSION_VOIDED")).isZero();
    }

    @Test
    @DisplayName("anular caja: 403 a los demás, 409 con versión vieja y 409 con pagos activos; con el pago anulado ya se puede")
    void voidCashGuards() throws Exception {
        long session = openCash(0);
        long paid = paidAccount();
        long version = sessionVersion(session);
        for (String user : List.of("laura", "camila", "jorge")) {
            as(user, post(C + "/cash-sessions/" + session + "/void"), Map.of("expectedVersion", version, "reason", "Motivo de prueba"))
                    .andExpect(status().isForbidden());
        }
        as("admin", post(C + "/cash-sessions/" + session + "/void"), Map.of("expectedVersion", version - 1, "reason", "Motivo de prueba"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_CASH_SESSION"));
        as("admin", post(C + "/cash-sessions/" + session + "/void"), Map.of("expectedVersion", version, "reason", "Motivo de prueba"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CASH_SESSION_HAS_PAYMENTS"));
        JsonNode row = body(as("admin", get(C + "/cash-sessions"), null)).get(0);
        assertThat(row.get("voidable").asBoolean()).isFalse();
        assertThat(row.get("activePayments").asLong()).isEqualTo(1);

        as("admin", post(C + "/accounts/" + paid + "/void"), voidBody(version(paid), false, "Práctica de capacitación")).andExpect(status().isOk());
        as("admin", post(C + "/cash-sessions/" + session + "/void"),
                Map.of("expectedVersion", sessionVersion(session), "reason", "Sin ventas")).andExpect(status().isOk());
    }

    // ---- reiniciar datos operativos

    @Test
    @DisplayName("reiniciar: exige REINICIAR y motivo, solo ADMIN, y se bloquea con cuentas abiertas sin tocar nada")
    void resetGuards() throws Exception {
        Map<String, Object> ok = Map.of("confirmation", "REINICIAR", "reason", "Empezar limpio");
        for (String user : List.of("laura", "camila", "jorge")) {
            as(user, post(C + "/reset"), ok).andExpect(status().isForbidden());
        }
        as("admin", post(C + "/reset"), Map.of("confirmation", "reiniciar", "reason", "Motivo de prueba")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CONFIRMATION_MISMATCH"));
        as("admin", post(C + "/reset"), Map.of("confirmation", "REINICIAR", "reason", " ")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        send(account, 1); // la cuenta sigue OPEN
        as("admin", post(C + "/reset"), ok).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OPEN_ACCOUNTS_EXIST"));
        assertThat(count("SELECT count(*) FROM account")).isEqualTo(1);
        assertThat(onHand()).isEqualTo(900);
    }

    @Test
    @DisplayName("reiniciar sin respaldo no borra nada: si pg_dump falla, la base queda intacta")
    void resetAbortsWhenBackupFails() throws Exception {
        openCash(0);
        paidAccount();
        when(backup.backup()).thenThrow(
                BusinessException.coded(HttpStatus.INTERNAL_SERVER_ERROR, "BACKUP_FAILED", "pg_dump falló"));
        as("admin", post(C + "/reset"), Map.of("confirmation", "REINICIAR", "reason", "Limpio para empezar"))
                .andExpect(status().isInternalServerError()).andExpect(jsonPath("$.code").value("BACKUP_FAILED"));
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(auditCount("DATA_RESET")).isZero();
    }

    @Test
    @DisplayName("reiniciar: borra lo operativo, reinicia tickets en 1, conserva el catálogo y deja el inventario cuadrado con un ajuste neto")
    void resetWipesOperationalDataAndKeepsCatalog() throws Exception {
        openCash(30_000);
        paidAccount();
        long stock = onHand();
        long entries = count("SELECT count(*) FROM inventory_movement WHERE type = 'ENTRY'");
        long products = count("SELECT count(*) FROM product");
        long userCount = count("SELECT count(*) FROM app_user");
        long maxEntryId = count("SELECT max(id) FROM inventory_movement WHERE type = 'ENTRY'");

        as("admin", post(C + "/reset"), Map.of("confirmation", "REINICIAR", "reason", "Empezar limpio"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.backupFile").value("mongui_reset_test.dump"))
                .andExpect(jsonPath("$.deleted.accounts").value(1)).andExpect(jsonPath("$.deleted.payments").value(1));

        for (String t : List.of("account", "command", "command_item", "command_item_option", "payment", "payment_line",
                "cash_session", "cash_movement", "cash_count", "cash_method_report", "notification", "idempotency_key",
                "table_release_audit")) {
            assertThat(count("SELECT count(*) FROM " + t)).as(t).isZero();
        }
        assertThat(count("SELECT count(*) FROM product")).isEqualTo(products);
        assertThat(count("SELECT count(*) FROM app_user")).isEqualTo(userCount);
        assertThat(count("SELECT count(*) FROM dining_table")).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM payment_method")).isEqualTo(2);
        assertThat(onHand()).isEqualTo(stock);
        assertThat(count("SELECT count(*) FROM inventory_movement WHERE type = 'ENTRY'")).isEqualTo(entries);
        assertThat(count("SELECT max(id) FROM inventory_movement WHERE type = 'ENTRY'")).isEqualTo(maxEntryId);
        assertThat(count("SELECT count(*) FROM inventory_movement WHERE type IN ('SALE', 'SALE_REVERSAL')")).isZero();
        assertThat(count("SELECT count(*) FROM inventory_movement WHERE type = 'ADJUSTMENT'")).isEqualTo(1);
        assertThat(count("""
                SELECT count(*) FROM inventory_item i WHERE i.quantity_on_hand <>
                  (SELECT coalesce(sum(m.quantity_change), 0) FROM inventory_movement m WHERE m.inventory_item_id = i.id)
                """)).isZero();
        assertThat(count("""
                SELECT count(*) FROM pg_trigger
                WHERE tgname = 'trg_inventory_movement_immutable' AND tgenabled = 'O'
                  AND tgrelid = 'public.inventory_movement'::regclass
                """))
                .isEqualTo(1);
        assertThat(auditCount("DATA_RESET")).isEqualTo(1);

        long fresh = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", table)));
        assertThat(jdbcTemplate.queryForObject("SELECT ticket_number FROM account WHERE id = ?", Long.class, fresh)).isEqualTo(1);
        assertThat(fresh).isEqualTo(1);
    }

    @Test
    @DisplayName("reiniciar con un inventario que no cuadra con sus movimientos revierte todo: no se borra nada")
    void resetRollsBackWhenInventoryDoesNotAddUp() throws Exception {
        openCash(0);
        paidAccount();
        jdbcTemplate.update("UPDATE inventory_item SET quantity_on_hand = quantity_on_hand + 7");
        as("admin", post(C + "/reset"), Map.of("confirmation", "REINICIAR", "reason", "Limpio para empezar")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVENTORY_MISMATCH"));
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM account")).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM inventory_movement WHERE type = 'SALE'")).isEqualTo(1);
        assertThat(auditCount("DATA_RESET")).isZero();
    }

    // ---- auditoría y permisos de lectura

    @Test
    @DisplayName("la auditoría reúne liberar mesa y las correcciones, solo para ADMIN, con filtro por tipo")
    void auditMergesReleasesAndCorrections() throws Exception {
        long item = send(account, 1);
        as("admin", post(C + "/items/" + item + "/remove"), removal(account, true, "Error de digitación")).andExpect(status().isOk());
        as("admin", post("/api/v1/tables/" + table + "/release"), Map.of("expectedVersion", version(account), "force", false))
                .andExpect(status().isOk());

        JsonNode all = body(as("admin", get(C + "/audit"), null).andExpect(status().isOk()));
        assertThat(all.get("totalElements").asLong()).isEqualTo(2);
        assertThat(List.of(all.get("content").get(0).get("kind").asString(), all.get("content").get(1).get("kind").asString()))
                .containsExactlyInAnyOrder("ITEM_REMOVED", "TABLE_RELEASE");
        assertThat(body(as("admin", get(C + "/audit").param("kind", "TABLE_RELEASE"), null)).get("totalElements").asLong())
                .isEqualTo(1);
        as("admin", get(C + "/audit").param("kind", "NOPE"), null).andExpect(status().isBadRequest());
        for (String user : List.of("laura", "camila", "jorge")) {
            as(user, get(C + "/audit"), null).andExpect(status().isForbidden());
            as(user, get(C + "/open-accounts"), null).andExpect(status().isForbidden());
            as(user, get(C + "/paid-accounts"), null).andExpect(status().isForbidden());
            as(user, get(C + "/cash-sessions"), null).andExpect(status().isForbidden());
        }
    }

    // ---- motivo mínimo y filtros de la auditoría

    @Test
    @DisplayName("motivo de menos de 10 caracteres (recortado): 400 REASON_REQUIRED en las cuatro correcciones, sin tocar nada")
    void shortReasonIsRejectedEverywhere() throws Exception {
        long item = send(account, 1);
        long session = openCash(100_000);
        as("admin", post(C + "/items/" + item + "/remove"), removal(account, true, "  corto  ")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"))
                .andExpect(jsonPath("$.detail").value("El motivo debe tener al menos 10 caracteres (tiene 5)."));
        as("admin", post(C + "/accounts/" + account + "/void"), voidBody(version(account), false, "corto")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        as("admin", post(C + "/cash-sessions/" + session + "/void"), Map.of("expectedVersion", sessionVersion(session), "reason", "corto"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        as("admin", post(C + "/reset"), Map.of("confirmation", "REINICIAR", "reason", "corto")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        assertThat(accountStatus(account)).isEqualTo("OPEN");
        assertThat(auditCount("ITEM_REMOVED")).isZero();
        assertThat(auditCount("DATA_RESET")).isZero();
    }

    private void auditRow(String kind, long actorId, String at, String reason) {
        jdbcTemplate.update("""
                INSERT INTO correction_audit (kind, actor_id, created_at, entity_type, entity_id, reason, before_state, after_state)
                VALUES (?, ?, CAST(? AS timestamptz), 'ACCOUNT', 1, ?, '{}'::jsonb, '{}'::jsonb)
                """, kind, actorId, at, reason);
    }

    @Test
    @DisplayName("auditoría: filtra en el servidor por tipo, usuario y fechas (día de Colombia, inclusivo) y pagina en el backend")
    void auditFiltersAndPaginatesOnTheServer() throws Exception {
        long admin = jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'admin'", Long.class);
        long camila = jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'camila'", Long.class);
        auditRow("ACCOUNT_VOIDED", admin, "2026-12-20T03:30:00Z", "Cae el 19 en Colombia"); // 19/12 22:30 Bogotá
        auditRow("ITEM_REMOVED", admin, "2026-12-20T05:00:00Z", "Primer instante del 20"); // 20/12 00:00 Bogotá
        auditRow("ITEM_REMOVED", camila, "2026-12-21T04:59:59Z", "Último instante del 20"); // 20/12 23:59:59 Bogotá
        auditRow("ITEM_REMOVED", admin, "2026-12-21T05:00:00Z", "Primer instante del 21");

        JsonNode day20 = body(as("admin", get(C + "/audit").param("from", "2026-12-20").param("to", "2026-12-20"), null).andExpect(status().isOk()));
        assertThat(day20.get("totalElements").asLong()).isEqualTo(2);
        assertThat(List.of(day20.get("content").get(0).get("reason").asString(), day20.get("content").get(1).get("reason").asString()))
                .containsExactly("Último instante del 20", "Primer instante del 20");

        assertThat(body(as("admin", get(C + "/audit").param("from", "2026-12-20"), null)).get("totalElements").asLong()).isEqualTo(3);
        assertThat(body(as("admin", get(C + "/audit").param("to", "2026-12-19"), null)).get("totalElements").asLong()).isEqualTo(1);
        assertThat(body(as("admin", get(C + "/audit").param("actorId", String.valueOf(camila)), null)).get("totalElements").asLong())
                .isEqualTo(1);
        assertThat(body(as("admin", get(C + "/audit").param("kind", "ITEM_REMOVED").param("actorId", String.valueOf(admin)), null))
                .get("totalElements").asLong()).isEqualTo(2);

        JsonNode first = body(as("admin", get(C + "/audit").param("size", "3").param("page", "0"), null));
        JsonNode second = body(as("admin", get(C + "/audit").param("size", "3").param("page", "1"), null));
        assertThat(first.get("totalElements").asLong()).isEqualTo(4);
        assertThat(first.get("content").size()).isEqualTo(3);
        assertThat(second.get("content").size()).isEqualTo(1);
        assertThat(second.get("content").get(0).get("reason").asString()).isEqualTo("Cae el 19 en Colombia");

        as("admin", get(C + "/audit").param("from", "2026-12-21").param("to", "2026-12-20"), null).andExpect(status().isBadRequest());
        as("admin", get(C + "/audit").param("from", "no-es-fecha"), null).andExpect(status().isBadRequest());
    }
}
