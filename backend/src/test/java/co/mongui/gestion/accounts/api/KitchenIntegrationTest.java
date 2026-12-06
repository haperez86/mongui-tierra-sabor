package co.mongui.gestion.accounts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;

/** E5-4 a E5-6: tablero de cocina y transiciones de un plato, contra base de datos. */
class KitchenIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";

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

    private static Map<String, Object> line(long product, int quantity) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", product);
        line.put("quantity", quantity);
        return line;
    }

    private void sendCommand(String key, Map<String, Object>... lines) throws Exception {
        MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + account + "/commands")
                .header("Idempotency-Key", key);
        as("laura", request, Map.of("items", List.of(lines))).andExpect(status().isCreated());
    }

    private long itemId(String product) {
        return jdbcTemplate.queryForObject("SELECT id FROM command_item WHERE product_name = ?", Long.class, product);
    }

    private ResultActions move(String user, long item, String from, String to) throws Exception {
        return as(user, patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to));
    }

    private String statusOf(long item) {
        return jdbcTemplate.queryForObject("SELECT status FROM command_item WHERE id = ?", String.class, item);
    }

    @Test
    @DisplayName("S6 CA-15 el tablero lista solo platos de cocina vivos, por comanda, sin ningún campo de precio")
    @SuppressWarnings("unchecked")
    void boardShowsOnlyLiveKitchenItemsWithoutPrices() throws Exception {
        sendCommand("k1", line(dish, 2), line(drink, 1));
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.serverTime").exists()).andExpect(jsonPath("$.tickets", hasSize(1)))
                .andExpect(jsonPath("$.tickets[0].sequence").value(1)).andExpect(jsonPath("$.tickets[0].table").value(4))
                .andExpect(jsonPath("$.tickets[0].items", hasSize(1)))
                .andExpect(jsonPath("$.tickets[0].items[0].product").value("Sopa"))
                .andExpect(jsonPath("$.tickets[0].items[0].quantity").value(2))
                .andExpect(jsonPath("$.tickets[0].items[0].status").value("PENDING"))
                .andExpect(jsonPath("$.tickets[0].items[0].price").doesNotExist())
                .andExpect(jsonPath("$.tickets[0].items[0].unitPrice").doesNotExist());
        String raw = as("jorge", get("/api/v1/kitchen/board"), null).andReturn().getResponse().getContentAsString();
        assertThat(raw).doesNotContain("rice").doesNotContain("4000").doesNotContain("total");
    }

    @Test
    @DisplayName("S3 CA-04 el tablero (recuperación desde la base de datos) devuelve la observación de cada plato de cocina de la comanda")
    void boardCarriesTheNoteOfEachKitchenItem() throws Exception {
        Map<String, Object> noted = line(dish, 1);
        noted.put("note", "SIN CEBOLLA");
        sendCommand("k1", noted, line(dish, 2));
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.tickets", hasSize(1))).andExpect(jsonPath("$.tickets[0].items", hasSize(2)))
                .andExpect(jsonPath("$.tickets[0].items[0].quantity").value(1))
                .andExpect(jsonPath("$.tickets[0].items[0].note").value("SIN CEBOLLA"))
                .andExpect(jsonPath("$.tickets[0].items[1].quantity").value(2));
        as("admin", get("/api/v1/kitchen/board"), null).andExpect(jsonPath("$.tickets[0].items[0].note").value("SIN CEBOLLA"));
    }

    @Test
    @DisplayName("S6 el tablero ordena por hora de envío y excluye platos entregados y cancelados")
    @SuppressWarnings("unchecked")
    void boardOrderingAndExclusions() throws Exception {
        sendCommand("k1", line(dish, 1));
        sendCommand("k2", line(dish, 3));
        List<Long> ids = jdbcTemplate.queryForList("SELECT id FROM command_item ORDER BY id", Long.class);
        // el primero llega a DELIVERED y sale del tablero
        move("jorge", ids.get(0), "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        move("jorge", ids.get(0), "IN_PREPARATION", "READY").andExpect(status().isOk());
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(jsonPath("$.tickets", hasSize(2)))
                .andExpect(jsonPath("$.tickets[0].sequence").value(1))
                .andExpect(jsonPath("$.tickets[0].items[0].status").value("READY"))
                .andExpect(jsonPath("$.tickets[1].sequence").value(2));
        move("laura", ids.get(0), "READY", "DELIVERED").andExpect(status().isOk());
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(jsonPath("$.tickets", hasSize(1)))
                .andExpect(jsonPath("$.tickets[0].sequence").value(2));
        // un plato cancelado (estado fijado en base: la cancelación llega en T7) tampoco aparece
        jdbcTemplate.update("UPDATE command_item SET status = 'CANCELLED', cancelled_at = now() WHERE id = ?",
                ids.get(1));
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(jsonPath("$.tickets", hasSize(0)));
    }

    @Test
    @DisplayName("S6 el tablero lo ven cocina y administrador; mesero y cajero 403; sin sesión 401")
    void boardRoles() throws Exception {
        as("camila", get("/api/v1/kitchen/board"), null).andExpect(status().isForbidden());
        as("laura", get("/api/v1/kitchen/board"), null).andExpect(status().isForbidden());
        as("admin", get("/api/v1/kitchen/board"), null).andExpect(status().isOk());
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(status().isOk());
        anonymous(get("/api/v1/kitchen/board"), null).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("S3 cocina avanza PENDING → IN_PREPARATION → READY y el mesero responsable entrega; quedan las horas")
    void fullLifecycle() throws Exception {
        sendCommand("k1", line(dish, 1));
        long item = itemId("Sopa");
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(item)).andExpect(jsonPath("$.status").value("IN_PREPARATION"));
        move("jorge", item, "IN_PREPARATION", "READY").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("READY"));
        assertThat(jdbcTemplate.queryForObject("SELECT ready_at IS NOT NULL FROM command_item WHERE id = ?",
                Boolean.class, item)).isTrue();
        move("laura", item, "READY", "DELIVERED").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DELIVERED"));
        assertThat(jdbcTemplate.queryForObject("SELECT delivered_at IS NOT NULL FROM command_item WHERE id = ?",
                Boolean.class, item)).isTrue();
    }

    @Test
    @DisplayName("S3 DP-02 un plato de venta directa nace READY: el responsable lo entrega sin pasar por cocina")
    void directItemIsDelivered() throws Exception {
        sendCommand("k1", line(drink, 1));
        long item = itemId("Jugo");
        move("laura", item, "READY", "DELIVERED").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DELIVERED"));
    }

    @Test
    @DisplayName("S3 RP-01 otro mesero no entrega: 403 NOT_RESPONSIBLE; cocina no entrega: 403 TRANSITION_NOT_ALLOWED")
    void rolesAndResponsibility() throws Exception {
        sendCommand("k1", line(drink, 1));
        long item = itemId("Jugo");
        move("pedro", item, "READY", "DELIVERED").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_RESPONSIBLE"));
        move("jorge", item, "READY", "DELIVERED").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("TRANSITION_NOT_ALLOWED"));
        move("admin", item, "READY", "DELIVERED").andExpect(status().isForbidden());
        move("camila", item, "READY", "DELIVERED").andExpect(status().isForbidden());
        assertThat(statusOf(item)).isEqualTo("READY");
    }

    @Test
    @DisplayName("S3 DP-03 sin retrocesos ni cancelación por PATCH; plato inexistente 404; from desactualizado 409 STALE_STATE")
    void invalidMoves() throws Exception {
        sendCommand("k1", line(dish, 1));
        long item = itemId("Sopa");
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        move("jorge", item, "IN_PREPARATION", "PENDING").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("TRANSITION_NOT_ALLOWED"));
        move("jorge", item, "IN_PREPARATION", "CANCELLED").andExpect(status().isForbidden());
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_STATE"));
        move("jorge", 999999, "PENDING", "IN_PREPARATION").andExpect(status().isNotFound());
        assertThat(statusOf(item)).isEqualTo("IN_PREPARATION");
    }

    @Test
    @DisplayName("S3 CA-06 el cambio de un plato no altera los demás ni la versión de la cuenta")
    void otherItemsUnchanged() throws Exception {
        sendCommand("k1", line(dish, 1));
        sendCommand("k2", line(dish, 1));
        List<Long> ids = jdbcTemplate.queryForList("SELECT id FROM command_item ORDER BY id", Long.class);
        long versionBefore = jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class,
                account);
        move("jorge", ids.get(0), "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        assertThat(statusOf(ids.get(1))).isEqualTo("PENDING");
        assertThat(jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, account))
                .isEqualTo(versionBefore);
    }

    @Test
    @DisplayName("S3 CA-06 dos cocineros simultáneos PENDING → IN_PREPARATION: una respuesta 200 y la otra 409 STALE_STATE")
    void simultaneousTransition() throws Exception {
        sendCommand("k1", line(dish, 1));
        long item = itemId("Sopa");
        String jorge = login("jorge");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Integer> statuses = new ArrayList<>();
        List<String> losers = new ArrayList<>();
        try {
            List<Future<org.springframework.mock.web.MockHttpServletResponse>> results = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    MockHttpServletRequestBuilder request = patch("/api/v1/items/" + item + "/status");
                    return withToken(jorge, request, Map.of("from", "PENDING", "to", "IN_PREPARATION")).andReturn()
                            .getResponse();
                }));
            }
            start.countDown();
            for (Future<org.springframework.mock.web.MockHttpServletResponse> f : results) {
                var response = f.get();
                statuses.add(response.getStatus());
                if (response.getStatus() == 409) {
                    losers.add(json.readTree(response.getContentAsString()).path("code").asText());
                }
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        // FA-07: el perdedor no recibe cualquier 409, sino el de transición desactualizada.
        assertThat(losers).containsExactly("STALE_STATE");
        assertThat(statusOf(item)).isEqualTo("IN_PREPARATION");
    }
}
