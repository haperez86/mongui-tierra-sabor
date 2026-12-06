package co.mongui.gestion.accounts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.accounts.application.CommandSentEvent;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;

/** E5-1 a E5-3: envío de comandas, precio congelado, idempotencia, bloqueo de la cuenta y evento interno. */
@RecordApplicationEvents
class CommandIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";

    @Autowired
    private ApplicationEvents events;

    private long dish;
    private long drink;
    private long account;

    @BeforeEach
    void seedMenuAndAccount() throws Exception {
        users.create("pedro", "Pedro Mesero", "pedro123", Role.WAITER);
        long category = idOf(as("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        dish = idOf(as("admin", post("/api/v1/products"), product("Sopa", category, 4000, "DISH")));
        drink = idOf(as("admin", post("/api/v1/products"), product("Jugo", category, 3000, "DIRECT")));
        long table = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 4)));
        account = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", table)));
    }

    private static Map<String, Object> product(String name, long categoryId, long price, String kind) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("categoryId", categoryId);
        body.put("price", price);
        body.put("kind", kind);
        return body;
    }

    private long idOf(org.springframework.test.web.servlet.ResultActions result) throws Exception {
        return json.readTree(result.andExpect(status().is2xxSuccessful()).andReturn().getResponse()
                .getContentAsString()).get("id").asLong();
    }

    private static Map<String, Object> line(long product, int quantity, String note) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", product);
        line.put("quantity", quantity);
        if (note != null) {
            line.put("note", note);
        }
        return line;
    }

    private static Map<String, Object> body(Map<String, Object>... lines) {
        return Map.of("items", List.of(lines));
    }

    private org.springframework.test.web.servlet.ResultActions send(String waiter, long accountId, String key,
            Object body) throws Exception {
        MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + accountId + "/commands");
        if (key != null) {
            request.header("Idempotency-Key", key);
        }
        return as(waiter, request, body);
    }

    private long count(String table) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM " + table, Long.class);
    }

    private long accountVersion() {
        return jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, account);
    }

    // ---- E5-1 envío

    @Test
    @DisplayName("S3 CA-04 CA-11 enviar: 201, secuencia 1, platos de cocina PENDING y bebida READY (DP-02), total y versión actualizados; la segunda comanda es la 2")
    @SuppressWarnings("unchecked")
    void sendCommands() throws Exception {
        send("laura", account, "k1", body(line(dish, 2, "sin sal"), line(drink, 1, null))).andExpect(status().isCreated())
                .andExpect(jsonPath("$.sequence").value(1)).andExpect(jsonPath("$.accountVersion").value(2))
                .andExpect(jsonPath("$.items", hasSize(2))).andExpect(jsonPath("$.items[0].status").value("PENDING"))
                .andExpect(jsonPath("$.items[1].status").value("READY"));
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(11000))
                .andExpect(jsonPath("$.version").value(2)).andExpect(jsonPath("$.commands", hasSize(1)))
                .andExpect(jsonPath("$.commands[0].items[0].product").value("Sopa"))
                .andExpect(jsonPath("$.commands[0].items[0].note").value("sin sal"))
                .andExpect(jsonPath("$.commands[0].items[1].note").doesNotExist());
        assertThat(jdbcTemplate.queryForObject(
                "SELECT ready_at IS NOT NULL FROM command_item WHERE product_name = 'Jugo'", Boolean.class)).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT ready_at IS NULL FROM command_item WHERE product_name = 'Sopa'", Boolean.class)).isTrue();

        send("laura", account, "k2", body(line(dish, 1, null))).andExpect(status().isCreated())
                .andExpect(jsonPath("$.sequence").value(2)).andExpect(jsonPath("$.accountVersion").value(3));
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(15000))
                .andExpect(jsonPath("$.commands", hasSize(2)));
        assertThat(count("notification")).isZero();
    }

    @Test
    @DisplayName("S3 RN-08 el precio y el nombre se congelan: cambiar el menú después no altera la cuenta")
    void priceIsFrozen() throws Exception {
        send("laura", account, "k1", body(line(dish, 1, null))).andExpect(status().isCreated());
        as("admin", patch("/api/v1/products/" + dish), Map.of("name", "Sopa nueva", "categoryId",
                jdbcTemplate.queryForObject("SELECT category_id FROM product WHERE id = ?", Long.class, dish),
                "price", 9000, "kind", "DISH")).andExpect(status().isOk());
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(4000))
                .andExpect(jsonPath("$.commands[0].items[0].product").value("Sopa"))
                .andExpect(jsonPath("$.commands[0].items[0].unitPrice").value(4000));
        send("laura", account, "k2", body(line(dish, 1, null))).andExpect(status().isCreated());
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(13000));
    }

    @Test
    @DisplayName("S3 DP-21 observación: hasta 140 caracteres; más → 400 NOTE_TOO_LONG sin efectos; en blanco equivale a ninguna")
    void notes() throws Exception {
        send("laura", account, "k1", body(line(dish, 1, "x".repeat(140)))).andExpect(status().isCreated());
        send("laura", account, "k2", body(line(dish, 1, "x".repeat(141)))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NOTE_TOO_LONG"));
        send("laura", account, "k3", body(line(dish, 1, "   "))).andExpect(status().isCreated());
        assertThat(count("command")).isEqualTo(2);
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM command_item WHERE note IS NULL", Long.class))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("S3 la comanda entra completa o no entra: un plato inválido rechaza todo (404 inexistente, 422 retirado de la carta, 400 sin platos o cantidad 0)")
    void allOrNothing() throws Exception {
        send("laura", account, "k1", body(line(dish, 1, null), line(99999, 1, null))).andExpect(status().isNotFound());
        as("admin", patch("/api/v1/products/" + drink + "/active"), Map.of("active", false)).andExpect(status().isOk());
        send("laura", account, "k2", body(line(dish, 1, null), line(drink, 1, null)))
                .andExpect(status().isUnprocessableContent());
        send("laura", account, "k3", Map.of("items", List.of())).andExpect(status().isBadRequest());
        send("laura", account, "k4", body(line(dish, 0, null))).andExpect(status().isBadRequest());
        assertThat(count("command")).isZero();
        assertThat(count("command_item")).isZero();
        assertThat(accountVersion()).isEqualTo(1);
    }

    // ---- reglas de la cuenta y permisos

    @Test
    @DisplayName("S9 RN-03 cuenta en PAYMENT_REQUESTED: 409 ACCOUNT_NOT_OPEN y la clave no se consume; reabierta, la misma clave envía")
    void blockedWhenPaymentRequested() throws Exception {
        as("laura", post(ACCOUNTS + "/" + account + "/request-close"), null).andExpect(status().isOk());
        send("laura", account, "k1", body(line(dish, 1, null))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        assertThat(count("command")).isZero();
        as("laura", post(ACCOUNTS + "/" + account + "/reopen"), null).andExpect(status().isOk());
        send("laura", account, "k1", body(line(dish, 1, null))).andExpect(status().isCreated());
        assertThat(count("command")).isEqualTo(1);
    }

    @Test
    @DisplayName("S3 RP-01 solo el responsable envía: otro mesero 403 NOT_RESPONSIBLE; cajero, admin y cocina 403; sin sesión 401; cuenta inexistente 404")
    void permissions() throws Exception {
        send("pedro", account, "k1", body(line(dish, 1, null))).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_RESPONSIBLE"));
        for (String role : List.of("camila", "admin", "jorge")) {
            send(role, account, "k1", body(line(dish, 1, null))).andExpect(status().isForbidden());
        }
        anonymous(post(ACCOUNTS + "/" + account + "/commands").header("Idempotency-Key", "k1"),
                body(line(dish, 1, null))).andExpect(status().isUnauthorized());
        send("laura", 9999, "k1", body(line(dish, 1, null))).andExpect(status().isNotFound());
        assertThat(count("command")).isZero();
    }

    // ---- E5-2 idempotencia

    @Test
    @DisplayName("S3 CA-05 FA-09 misma clave y mismo cuerpo: 200 con Idempotency-Replayed y la respuesta original, una sola comanda")
    void idempotentReplay() throws Exception {
        String first = send("laura", account, "dup", body(line(dish, 1, "sin sal"))).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String second = send("laura", account, "dup", body(line(dish, 1, "sin sal"))).andExpect(status().isOk())
                .andExpect(header().string("Idempotency-Replayed", "true")).andReturn().getResponse()
                .getContentAsString();
        assertThat(json.readTree(second)).isEqualTo(json.readTree(first));
        assertThat(count("command")).isEqualTo(1);
        assertThat(count("command_item")).isEqualTo(1);
        assertThat(accountVersion()).isEqualTo(2);
        assertThat(events.stream(CommandSentEvent.class).count()).isEqualTo(1);
    }

    @Test
    @DisplayName("S3 la clave es obligatoria (400, también de más de 80 caracteres) y con otro cuerpo se rechaza con 422")
    void keyRules() throws Exception {
        send("laura", account, null, body(line(dish, 1, null))).andExpect(status().isBadRequest());
        send("laura", account, "k".repeat(81), body(line(dish, 1, null))).andExpect(status().isBadRequest());
        send("laura", account, "same", body(line(dish, 1, null))).andExpect(status().isCreated());
        send("laura", account, "same", body(line(dish, 2, null))).andExpect(status().isUnprocessableContent());
        assertThat(count("command")).isEqualTo(1);
    }

    // ---- evento interno

    @Test
    @DisplayName("S12 el envío publica un evento interno con commandId, accountId y por plato su id, producto y cantidad; sin inventario")
    void publishesInternalEvent() throws Exception {
        send("laura", account, "k1", body(line(dish, 2, null), line(drink, 3, null))).andExpect(status().isCreated());
        List<CommandSentEvent> sent = events.stream(CommandSentEvent.class).toList();
        assertThat(sent).hasSize(1);
        CommandSentEvent event = sent.getFirst();
        assertThat(event.accountId()).isEqualTo(account);
        assertThat(event.items()).extracting(CommandSentEvent.Item::productId).containsExactly(dish, drink);
        assertThat(event.items()).extracting(CommandSentEvent.Item::quantity).containsExactly(2, 3);
        assertThat(event.commandId()).isEqualTo(jdbcTemplate.queryForObject("SELECT id FROM command", Long.class));
        assertThat(count("inventory_movement")).isZero();

        send("laura", account, "k1", body(line(dish, 1, null))).andExpect(status().isUnprocessableContent());
        assertThat(events.stream(CommandSentEvent.class).count()).isEqualTo(1);
    }

    // ---- concurrencia

    @Test
    @DisplayName("S5 CA-12 FA-07 dos comandas simultáneas a la misma cuenta: las dos válidas, secuencias 1 y 2, versión +2 y total de ambas")
    void simultaneousCommands() throws Exception {
        String laura = login("laura");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (String key : List.of("a", "b")) {
                results.add(pool.submit(() -> {
                    start.await();
                    MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + account + "/commands")
                            .header("Idempotency-Key", key);
                    return withToken(laura, request, body(line(dish, 1, key))).andReturn().getResponse().getStatus();
                }));
            }
            start.countDown();
            for (Future<Integer> f : results) {
                assertThat(f.get()).isEqualTo(201);
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbcTemplate.queryForList("SELECT sequence FROM command ORDER BY sequence", Integer.class))
                .containsExactly(1, 2);
        assertThat(accountVersion()).isEqualTo(3);
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(8000));
    }

    @Test
    @DisplayName("S5 CA-05 doble clic simultáneo con la misma clave: una comanda; una respuesta 201 y la otra 200 de réplica")
    void simultaneousSameKey() throws Exception {
        String laura = login("laura");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + account + "/commands")
                            .header("Idempotency-Key", "double");
                    return withToken(laura, request, body(line(dish, 1, null))).andReturn().getResponse()
                            .getStatus();
                }));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : results) {
                statuses.add(f.get());
            }
            assertThat(statuses).containsExactlyInAnyOrder(201, 200);
        } finally {
            pool.shutdownNow();
        }
        assertThat(count("command")).isEqualTo(1);
        assertThat(accountVersion()).isEqualTo(2);
    }
}
