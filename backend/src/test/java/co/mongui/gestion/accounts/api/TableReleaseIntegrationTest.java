package co.mongui.gestion.accounts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.notifications.application.StreamHub;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;

/** Liberar mesa: permisos, versión, pedidos, force, auditoría, cuentas terminales y el evento {@code table.released}. */
class TableReleaseIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";

    @Autowired
    private StreamHub hub;

    private long dish;
    private long drink;
    private long table;
    private long account;

    @BeforeEach
    void seed() throws Exception {
        users.create("pedro", "Pedro Mesero", "pedro123", Role.WAITER);
        long category = idOf(as("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        dish = idOf(as("admin", post("/api/v1/products"), product("Sopa", category, 4000, "DISH")));
        drink = idOf(as("admin", post("/api/v1/products"), product("Jugo", category, 3000, "DIRECT")));
        table = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 4)));
        account = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", table)));
    }

    @AfterEach
    void closeStreams() {
        hub.closeAll();
    }

    private static Map<String, Object> product(String name, long categoryId, long price, String kind) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("categoryId", categoryId);
        body.put("price", price);
        body.put("kind", kind);
        return body;
    }

    private long idOf(ResultActions result) throws Exception {
        return json.readTree(result.andExpect(status().is2xxSuccessful()).andReturn().getResponse()
                .getContentAsString()).get("id").asLong();
    }

    private long send(String key, long product) throws Exception {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", product);
        line.put("quantity", 1);
        MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + account + "/commands").header("Idempotency-Key", key);
        return json.readTree(as("laura", request, Map.of("items", List.of(line))).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("items").get(0).get("id").asLong();
    }

    private ResultActions move(String user, long item, String from, String to) throws Exception {
        return as(user, patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to));
    }

    private long deliveredDish(String key) throws Exception {
        long item = send(key, dish);
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        move("jorge", item, "IN_PREPARATION", "READY").andExpect(status().isOk());
        move("laura", item, "READY", "DELIVERED").andExpect(status().isOk());
        return item;
    }

    private long version() {
        return jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, account);
    }

    private String accountStatus() {
        return jdbcTemplate.queryForObject("SELECT status FROM account WHERE id = ?", String.class, account);
    }

    private String itemStatus(long item) {
        return jdbcTemplate.queryForObject("SELECT status FROM command_item WHERE id = ?", String.class, item);
    }

    private long count(String sql) {
        return jdbcTemplate.queryForObject(sql, Long.class);
    }

    private ResultActions release(String user, boolean force, String reason, long expectedVersion) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("expectedVersion", expectedVersion);
        body.put("force", force);
        body.put("reason", reason);
        return as(user, post("/api/v1/tables/" + table + "/release"), body);
    }

    private MvcResult openStream(String user) throws Exception {
        return as(user, get("/api/v1/stream").accept(MediaType.TEXT_EVENT_STREAM), null)
                .andExpect(request().asyncStarted()).andReturn();
    }

    private static String content(MvcResult stream) throws Exception {
        return stream.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    // ---- mesa sin pedidos

    @Test
    @DisplayName("admin libera una mesa sin pedidos: cuenta CANCELLED con closed_at, versión +1, auditoría y mesa libre")
    void adminReleasesEmptyTable() throws Exception {
        long before = version();
        release("admin", false, null, before).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED")).andExpect(jsonPath("$.forced").value(false))
                .andExpect(jsonPath("$.cancelledItems").value(0)).andExpect(jsonPath("$.deliveredUnpaidItems").value(0));

        assertThat(accountStatus()).isEqualTo("CANCELLED");
        assertThat(version()).isEqualTo(before + 1);
        assertThat(count("SELECT count(*) FROM account WHERE id = " + account + " AND closed_at IS NOT NULL")).isEqualTo(1);
        Map<String, Object> audit = jdbcTemplate.queryForMap("SELECT * FROM table_release_audit WHERE account_id = ?", account);
        assertThat(audit.get("forced")).isEqualTo(false);
        assertThat(audit.get("released_by")).isEqualTo(
                jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'admin'", Long.class));
        assertThat(audit.get("previous_waiter_id")).isEqualTo(
                jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'laura'", Long.class));
        as("camila", get("/api/v1/tables"), null).andExpect(jsonPath("$[0].status").value("FREE"));
        // La mesa se puede volver a ocupar: otro mesero abre una cuenta nueva con otro ticket.
        long second = idOf(as("pedro", post(ACCOUNTS), Map.of("tableId", table)));
        assertThat(second).isNotEqualTo(account);
        assertThat(count("SELECT count(DISTINCT ticket_number) FROM account")).isEqualTo(2);
    }

    @Test
    @DisplayName("cajero libera una mesa sin pedidos: 200")
    void cashierReleasesEmptyTable() throws Exception {
        release("camila", false, "Los clientes se fueron", version()).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        assertThat(accountStatus()).isEqualTo("CANCELLED");
        assertThat(jdbcTemplate.queryForObject("SELECT reason FROM table_release_audit WHERE account_id = ?", String.class,
                account)).isEqualTo("Los clientes se fueron");
    }

    @Test
    @DisplayName("una mesa cuyos platos ya se cancelaron cuenta como sin pedidos")
    void allItemsCancelledCountsAsNoOrders() throws Exception {
        long item = send("k1", dish);
        as("laura", post("/api/v1/items/" + item + "/cancel"), null).andExpect(status().isOk());
        release("camila", false, null, version()).andExpect(status().isOk());
        assertThat(itemStatus(item)).isEqualTo("CANCELLED");
    }

    // ---- con pedidos

    @Test
    @DisplayName("con pedidos y sin force: 409 TABLE_HAS_ORDERS y no cambia nada (admin y cajero)")
    void ordersWithoutForce() throws Exception {
        long item = send("k1", dish);
        long v = version();
        for (String user : List.of("admin", "camila")) {
            release(user, false, null, v).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("TABLE_HAS_ORDERS"))
                    .andExpect(jsonPath("$.detail").value("La mesa tiene pedidos sin cobrar"));
        }
        assertThat(accountStatus()).isEqualTo("OPEN");
        assertThat(version()).isEqualTo(v);
        assertThat(itemStatus(item)).isEqualTo("PENDING");
        assertThat(count("SELECT count(*) FROM table_release_audit")).isZero();
    }

    @Test
    @DisplayName("force como admin: cancela lo no entregado, deja lo entregado como no cobrado y no borra nada")
    void adminForcesWithOrders() throws Exception {
        long pending = send("k1", dish);
        long inKitchen = send("k2", dish);
        move("jorge", inKitchen, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        long delivered = deliveredDish("k3");
        long directDrink = send("k4", drink);
        long commands = count("SELECT count(*) FROM command");
        long items = count("SELECT count(*) FROM command_item");
        long movements = count("SELECT count(*) FROM inventory_movement");
        long payments = count("SELECT count(*) FROM payment");
        MvcResult kitchen = openStream("jorge");
        MvcResult admin = openStream("admin");
        MvcResult other = openStream("pedro");
        MvcResult owner = openStream("laura");

        release("admin", true, "Cliente se fue sin pagar", version()).andExpect(status().isOk())
                .andExpect(jsonPath("$.forced").value(true)).andExpect(jsonPath("$.cancelledItems").value(3))
                .andExpect(jsonPath("$.deliveredUnpaidItems").value(1))
                .andExpect(jsonPath("$.deliveredUnpaidTotal").value(4000));

        assertThat(accountStatus()).isEqualTo("CANCELLED");
        assertThat(List.of(itemStatus(pending), itemStatus(inKitchen), itemStatus(directDrink)))
                .containsOnly("CANCELLED");
        assertThat(itemStatus(delivered)).isEqualTo("DELIVERED");
        // Nada se borra: comandas, platos, pagos y movimientos de inventario siguen ahí.
        assertThat(count("SELECT count(*) FROM command")).isEqualTo(commands);
        assertThat(count("SELECT count(*) FROM command_item")).isEqualTo(items);
        assertThat(count("SELECT count(*) FROM payment")).isEqualTo(payments);
        assertThat(count("SELECT count(*) FROM inventory_movement")).isGreaterThanOrEqualTo(movements);
        Map<String, Object> audit = jdbcTemplate.queryForMap("SELECT * FROM table_release_audit WHERE account_id = ?", account);
        assertThat(audit.get("forced")).isEqualTo(true);
        assertThat(audit.get("reason")).isEqualTo("Cliente se fue sin pagar");
        assertThat(audit.get("cancelled_items")).isEqualTo(3);
        assertThat(audit.get("delivered_unpaid_items")).isEqualTo(1);
        assertThat(audit.get("delivered_unpaid_total")).isEqualTo(4000L);
        // Eventos: cocina se entera de los platos cancelados; administrador, mesero vinculado y demás meseros, de la mesa.
        assertThat(content(kitchen)).contains("event:kds.item.cancelled").doesNotContain("table.released");
        for (MvcResult stream : List.of(admin, other, owner)) {
            assertThat(content(stream)).contains("event:table.released").contains("\"tableId\":" + table)
                    .contains("\"accountId\":" + account);
        }
        assertThat(content(owner)).contains("\"waiterId\":" + jdbcTemplate.queryForObject(
                "SELECT id FROM app_user WHERE username = 'laura'", Long.class));
    }

    @Test
    @DisplayName("force como cajero: 403 y no cambia nada; con pedidos y sin force, 409")
    void cashierCannotForce() throws Exception {
        long item = send("k1", dish);
        release("camila", true, "Quiero liberarla", version()).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORCE_ADMIN_ONLY"));
        assertThat(accountStatus()).isEqualTo("OPEN");
        assertThat(itemStatus(item)).isEqualTo("PENDING");
        release("camila", false, null, version()).andExpect(status().isConflict());
    }

    @Test
    @DisplayName("force exige motivo: sin motivo o en blanco, 400 REASON_REQUIRED")
    void forceRequiresReason() throws Exception {
        send("k1", dish);
        release("admin", true, null, version()).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        release("admin", true, "   ", version()).andExpect(status().isBadRequest());
        assertThat(accountStatus()).isEqualTo("OPEN");
    }

    @Test
    @DisplayName("force sobre una cuenta con el cierre solicitado (PAYMENT_REQUESTED) también libera la mesa")
    void forceOnPaymentRequested() throws Exception {
        long item = deliveredDish("k1");
        long pending = send("k2", dish);
        as("laura", post(ACCOUNTS + "/" + account + "/request-close"), null).andExpect(status().isOk());
        release("admin", true, "Se fueron", version()).andExpect(status().isOk());
        assertThat(accountStatus()).isEqualTo("CANCELLED");
        assertThat(itemStatus(item)).isEqualTo("DELIVERED");
        assertThat(itemStatus(pending)).isEqualTo("CANCELLED");
    }

    // ---- roles y versión

    @Test
    @DisplayName("mesero: 403 siempre, también el responsable de la cuenta y con la mesa vacía")
    void waiterIsAlwaysForbidden() throws Exception {
        for (String user : List.of("laura", "pedro")) {
            release(user, false, null, version()).andExpect(status().isForbidden());
            release(user, true, "motivo", version()).andExpect(status().isForbidden());
        }
        assertThat(accountStatus()).isEqualTo("OPEN");
        anonymous(post("/api/v1/tables/" + table + "/release"), Map.of("expectedVersion", 1, "force", false))
                .andExpect(status().isUnauthorized());
        as("jorge", post("/api/v1/tables/" + table + "/release"), Map.of("expectedVersion", 1, "force", false))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("versión vieja: 409 STALE_ACCOUNT y no se libera; con la versión actual sí")
    void staleVersion() throws Exception {
        long stale = version();
        send("k1", dish);
        assertThat(version()).isGreaterThan(stale);
        release("admin", true, "motivo", stale).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_ACCOUNT"));
        assertThat(accountStatus()).isEqualTo("OPEN");
        release("admin", true, "motivo", version()).andExpect(status().isOk());
    }

    @Test
    @DisplayName("sin expectedVersion: 400; mesa inexistente: 404; mesa libre: 409 TABLE_NOT_OCCUPIED")
    void invalidRequests() throws Exception {
        as("admin", post("/api/v1/tables/" + table + "/release"), Map.of("force", false)).andExpect(status().isBadRequest());
        as("admin", post("/api/v1/tables/999999/release"), Map.of("expectedVersion", 1, "force", false))
                .andExpect(status().isNotFound());
        release("admin", false, null, version()).andExpect(status().isOk());
        release("admin", false, null, version()).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_NOT_OCCUPIED"));
    }

    // ---- una cuenta CANCELLED es terminal

    @Test
    @DisplayName("una cuenta CANCELLED no admite comandas ni cobro y no aparece entre las cuentas vivas")
    void cancelledAccountIsTerminal() throws Exception {
        release("admin", false, null, version()).andExpect(status().isOk());
        Map<String, Object> line = Map.of("productId", dish, "quantity", 1);
        as("laura", post(ACCOUNTS + "/" + account + "/commands").header("Idempotency-Key", "late"),
                Map.of("items", List.of(line))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        as("camila", post(ACCOUNTS + "/" + account + "/payment").header("Idempotency-Key", "p1"),
                Map.of("expectedVersion", version(), "lines", List.of()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        as("camila", get(ACCOUNTS), null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        as("admin", get(ACCOUNTS + "?status=CANCELLED"), null).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].status").value("CANCELLED"));
    }

    // ---- canal de eventos

    @Test
    @DisplayName("administrador y cajero abren el canal de eventos")
    void adminAndCashierOpenTheStream() throws Exception {
        openStream("admin");
        openStream("camila");
        assertThat(hub.subscriberCount()).isEqualTo(2);
    }
}
