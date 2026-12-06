package co.mongui.gestion.accounts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.accounts.application.ItemCancelledEvent;
import co.mongui.gestion.notifications.application.StreamHub;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;

/** E5-7: cancelación de platos, descarte de la alerta, eventos y concurrencia. */
@RecordApplicationEvents
class ItemCancelIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";

    @Autowired
    private StreamHub hub;

    @Autowired
    private ApplicationEvents events;

    private long dish;
    private long drink;
    private long account;

    @BeforeEach
    void seed() throws Exception {
        users.create("pedro", "Pedro Mesero", "pedro123", Role.WAITER);
        long category = idOf(as("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        dish = idOf(as("admin", post("/api/v1/products"), product("Sopa", category, 4000, "DISH")));
        drink = idOf(as("admin", post("/api/v1/products"), product("Jugo", category, 3000, "DIRECT")));
        long table = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 4)));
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
        MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + account + "/commands")
                .header("Idempotency-Key", key);
        return json.readTree(as("laura", request, Map.of("items", List.of(line))).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("items").get(0).get("id").asLong();
    }

    private ResultActions move(String user, long item, String from, String to) throws Exception {
        return as(user, patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to));
    }

    private ResultActions cancel(String user, long item) throws Exception {
        return as(user, post("/api/v1/items/" + item + "/cancel"), null);
    }

    private long dishInState(String key, String state) throws Exception {
        long item = send(key, dish);
        if (!state.equals("PENDING")) {
            move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        }
        if (state.equals("READY") || state.equals("DELIVERED")) {
            move("jorge", item, "IN_PREPARATION", "READY").andExpect(status().isOk());
        }
        if (state.equals("DELIVERED")) {
            move("laura", item, "READY", "DELIVERED").andExpect(status().isOk());
        }
        return item;
    }

    private String statusOf(long item) {
        return jdbcTemplate.queryForObject("SELECT status FROM command_item WHERE id = ?", String.class, item);
    }

    private long accountVersion() {
        return jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, account);
    }

    private MvcResult openStream(String user) throws Exception {
        return as(user, get("/api/v1/stream").accept(MediaType.TEXT_EVENT_STREAM), null)
                .andExpect(request().asyncStarted()).andReturn();
    }

    private static String content(MvcResult stream) throws Exception {
        return stream.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    @Test
    @DisplayName("S14 FA-01 el mesero responsable cancela un plato PENDING: 200, queda quién y cuándo, sale del total y sube la versión")
    void waiterCancelsPending() throws Exception {
        long item = send("k1", dish);
        send("k2", dish);
        long versionBefore = accountVersion();
        cancel("laura", item).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(item))
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.accountVersion").value(versionBefore + 1));
        assertThat(jdbcTemplate.queryForObject("SELECT cancelled_at IS NOT NULL FROM command_item WHERE id = ?",
                Boolean.class, item)).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT cancelled_by FROM command_item WHERE id = ?", Long.class, item))
                .isEqualTo(jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'laura'", Long.class));
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(4000))
                .andExpect(jsonPath("$.version").value(versionBefore + 1));
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(jsonPath("$.tickets[?(@.sequence == 1)]", hasSize(0)))
                .andExpect(jsonPath("$.tickets", hasSize(1)));
    }

    @Test
    @DisplayName("S14 FA-01 el mesero con un plato en preparación o listo → 409 REQUIRES_APPROVAL y el plato no cambia")
    void waiterNeedsApprovalAfterPending() throws Exception {
        long preparing = dishInState("k1", "IN_PREPARATION");
        long ready = dishInState("k2", "READY");
        long version = accountVersion();
        cancel("laura", preparing).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REQUIRES_APPROVAL"));
        cancel("laura", ready).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REQUIRES_APPROVAL"));
        assertThat(statusOf(preparing)).isEqualTo("IN_PREPARATION");
        assertThat(statusOf(ready)).isEqualTo("READY");
        assertThat(accountVersion()).isEqualTo(version);
    }

    @Test
    @DisplayName("S14 S15 el administrador cancela directo en PENDING, IN_PREPARATION y READY, también uno de venta directa")
    void adminCancelsLiveItems() throws Exception {
        long pending = dishInState("k1", "PENDING");
        long preparing = dishInState("k2", "IN_PREPARATION");
        long ready = dishInState("k3", "READY");
        long direct = send("k4", drink);
        for (long item : List.of(pending, preparing, ready, direct)) {
            cancel("admin", item).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
            assertThat(statusOf(item)).isEqualTo("CANCELLED");
        }
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(0));
    }

    @Test
    @DisplayName("S9 RP-01 otro mesero → 403 NOT_RESPONSIBLE; cajero y cocina 403; sin sesión 401; plato inexistente 404")
    void rolesAndOwnership() throws Exception {
        long item = send("k1", dish);
        cancel("pedro", item).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("NOT_RESPONSIBLE"));
        cancel("camila", item).andExpect(status().isForbidden());
        cancel("jorge", item).andExpect(status().isForbidden());
        anonymous(post("/api/v1/items/" + item + "/cancel"), null).andExpect(status().isUnauthorized());
        cancel("laura", 999999).andExpect(status().isNotFound());
        cancel("admin", 999999).andExpect(status().isNotFound());
        assertThat(statusOf(item)).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("S15 Q4 Q6 un plato DELIVERED o ya CANCELLED no se cancela por ningún rol → 403 TRANSITION_NOT_ALLOWED")
    void deliveredAndCancelledAreNotCancellable() throws Exception {
        long delivered = dishInState("k1", "DELIVERED");
        long cancelled = send("k2", dish);
        cancel("laura", cancelled).andExpect(status().isOk());
        long version = accountVersion();
        for (long item : List.of(delivered, cancelled)) {
            cancel("laura", item).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("TRANSITION_NOT_ALLOWED"));
            cancel("admin", item).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("TRANSITION_NOT_ALLOWED"));
        }
        assertThat(statusOf(delivered)).isEqualTo("DELIVERED");
        assertThat(accountVersion()).isEqualTo(version);
    }

    @Test
    @DisplayName("S15 Q1 con la cuenta en PAYMENT_REQUESTED no cancela ningún rol (409 ACCOUNT_NOT_OPEN); reabierta, vuelve a poder")
    void accountNotOpen() throws Exception {
        long item = send("k1", dish);
        as("laura", post(ACCOUNTS + "/" + account + "/request-close"), null).andExpect(status().isOk());
        cancel("laura", item).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        cancel("admin", item).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        assertThat(statusOf(item)).isEqualTo("PENDING");
        as("laura", post(ACCOUNTS + "/" + account + "/reopen"), null).andExpect(status().isOk());
        cancel("laura", item).andExpect(status().isOk());
    }

    @Test
    @DisplayName("S15 Q1 FA-01 con la cuenta CLOSED no cancela ningún rol: 409 ACCOUNT_NOT_OPEN, el plato y la versión no cambian")
    void closedAccountCannotCancel() throws Exception {
        long item = send("k1", dish);
        long version = accountVersion();
        // Sin E7 no hay cierre por la API: el estado se fija en base (el CHECK exige closed_at con CLOSED).
        jdbcTemplate.update("UPDATE account SET status = 'CLOSED', closed_at = now() WHERE id = ?", account);
        cancel("laura", item).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        cancel("admin", item).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        assertThat(statusOf(item)).isEqualTo("PENDING");
        assertThat(accountVersion()).isEqualTo(version);
    }

    @Test
    @DisplayName("S3 FA-02 una comanda enviada no se edita: se cancela el plato y se envía uno nuevo; el total es solo el del plato nuevo")
    void correctionIsCancelPlusNewDish() throws Exception {
        long wrong = send("k1", dish);
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(4000));
        cancel("laura", wrong).andExpect(status().isOk());
        long right = send("k2", drink);
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(3000));
        assertThat(statusOf(wrong)).isEqualTo("CANCELLED");
        assertThat(statusOf(right)).isEqualTo("READY");

        // No hay forma de editar lo enviado: ninguna ruta de modificación de la comanda o del plato existe.
        long command = jdbcTemplate.queryForObject("SELECT command_id FROM command_item WHERE id = ?", Long.class, right);
        Map<String, Object> edit = Map.of("quantity", 9, "note", "editado");
        String commandUrl = ACCOUNTS + "/" + account + "/commands/" + command;
        String itemUrl = "/api/v1/items/" + right;
        as("laura", patch(commandUrl), edit).andExpect(status().is4xxClientError());
        as("laura", put(commandUrl), edit).andExpect(status().is4xxClientError());
        as("laura", delete(commandUrl), null).andExpect(status().is4xxClientError());
        as("laura", patch(itemUrl), edit).andExpect(status().is4xxClientError());
        as("laura", put(itemUrl), edit).andExpect(status().is4xxClientError());
        as("admin", patch(itemUrl), edit).andExpect(status().is4xxClientError());
        assertThat(jdbcTemplate.queryForObject("SELECT quantity FROM command_item WHERE id = ?", Integer.class, right))
                .isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("SELECT note FROM command_item WHERE id = ?", String.class, right)).isNull();
        as("laura", get(ACCOUNTS + "/" + account), null).andExpect(jsonPath("$.total").value(3000));
    }

    @Test
    @DisplayName("S16 Q2 un plato READY cancelado descarta su notificación sin pasar a ATTENDED: no se lista, no está en Listos")
    void readyCancelledDiscardsNotification() throws Exception {
        long item = dishInState("k1", "READY");
        as("laura", get("/api/v1/notifications"), null).andExpect(jsonPath("$", hasSize(1)));
        as("laura", get("/api/v1/waiter/ready-items"), null).andExpect(jsonPath("$", hasSize(1)));
        cancel("admin", item).andExpect(status().isOk());
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM notification WHERE command_item_id = ?",
                String.class, item)).isEqualTo("CREATED");
        as("laura", get("/api/v1/notifications"), null).andExpect(jsonPath("$", hasSize(0)));
        as("laura", get("/api/v1/notifications?status=CREATED,RECEIVED,ATTENDED"), null)
                .andExpect(jsonPath("$", hasSize(0)));
        as("laura", get("/api/v1/waiter/ready-items"), null).andExpect(jsonPath("$", hasSize(0)));
        // y tampoco se reenvía por Last-Event-ID
        MockHttpServletRequestBuilder reconnect = get("/api/v1/stream").accept(MediaType.TEXT_EVENT_STREAM)
                .header("Last-Event-ID", "0");
        MvcResult replay = as("laura", reconnect, null).andExpect(request().asyncStarted()).andReturn();
        assertThat(content(replay)).doesNotContain("item.ready");
    }

    @Test
    @DisplayName("S16 Q5 kds.item.cancelled llega a cocina y al mesero responsable con itemId y mesa; a otro mesero, al cajero y al administrador no")
    void cancelledEventRouting() throws Exception {
        long item = dishInState("k1", "READY");
        MvcResult kitchen = openStream("jorge");
        MvcResult waiter = openStream("laura");
        MvcResult other = openStream("pedro");
        MvcResult cashier = openStream("camila");
        MvcResult admin = openStream("admin");
        cancel("admin", item).andExpect(status().isOk());
        for (MvcResult recipient : List.of(kitchen, waiter)) {
            assertThat(content(recipient)).contains("event:kds.item.cancelled").contains("\"itemId\":" + item)
                    .contains("\"table\":4");
        }
        for (MvcResult none : List.of(other, cashier, admin)) {
            assertThat(content(none)).doesNotContain("kds.item.cancelled");
        }
    }

    @Test
    @DisplayName("S12 la cancelación publica el evento interno con commandId, accountId y commandItemId; un rechazo no publica nada")
    void internalEvent() throws Exception {
        long item = send("k1", dish);
        long delivered = dishInState("k2", "DELIVERED");
        long commandId = jdbcTemplate.queryForObject("SELECT command_id FROM command_item WHERE id = ?", Long.class,
                item);
        events.clear();
        cancel("laura", delivered).andExpect(status().isForbidden());
        assertThat(events.stream(ItemCancelledEvent.class).count()).isZero();
        cancel("laura", item).andExpect(status().isOk());
        assertThat(events.stream(ItemCancelledEvent.class).toList())
                .containsExactly(new ItemCancelledEvent(item, commandId, account));
    }

    @Test
    @DisplayName("S14 cancelar un plato no cambia los demás platos de la cuenta")
    void otherItemsUnchanged() throws Exception {
        long target = send("k1", dish);
        long other = dishInState("k2", "IN_PREPARATION");
        cancel("laura", target).andExpect(status().isOk());
        assertThat(statusOf(other)).isEqualTo("IN_PREPARATION");
    }

    @Test
    @DisplayName("S14 FA-07 dos cancelaciones simultáneas del mismo plato: una 200 y otra 403 TRANSITION_NOT_ALLOWED; la versión sube una vez")
    void simultaneousCancels() throws Exception {
        long item = send("k1", dish);
        long version = accountVersion();
        String laura = login("laura");
        String admin = login("admin");
        List<Integer> statuses = race(
                () -> withToken(laura, post("/api/v1/items/" + item + "/cancel"), null).andReturn().getResponse()
                        .getStatus(),
                () -> withToken(admin, post("/api/v1/items/" + item + "/cancel"), null).andReturn().getResponse()
                        .getStatus());
        assertThat(statuses).containsExactlyInAnyOrder(200, 403);
        assertThat(statusOf(item)).isEqualTo("CANCELLED");
        assertThat(accountVersion()).isEqualTo(version + 1);
    }

    @Test
    @DisplayName("S14 una cancelación y una solicitud de cierre simultáneas se serializan: si el cierre gana, la cancelación es 409 ACCOUNT_NOT_OPEN")
    void cancelAgainstRequestClose() throws Exception {
        long item = send("k1", dish);
        String laura = login("laura");
        List<Integer> statuses = race(
                () -> withToken(laura, post("/api/v1/items/" + item + "/cancel"), null).andReturn().getResponse()
                        .getStatus(),
                () -> withToken(laura, post(ACCOUNTS + "/" + account + "/request-close"), null).andReturn()
                        .getResponse().getStatus());
        int cancelStatus = statuses.get(0);
        assertThat(statuses.get(1)).isEqualTo(200);
        assertThat(cancelStatus).isIn(200, 409);
        assertThat(statusOf(item)).isEqualTo(cancelStatus == 200 ? "CANCELLED" : "PENDING");
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM account WHERE id = ?", String.class, account))
                .isEqualTo("PAYMENT_REQUESTED");
    }

    @Test
    @DisplayName("S14 una cancelación y el paso a READY simultáneos: el plato termina CANCELLED y su alerta no es visible")
    void cancelAgainstReady() throws Exception {
        long item = dishInState("k1", "IN_PREPARATION");
        String jorge = login("jorge");
        String admin = login("admin");
        List<Integer> statuses = race(
                () -> withToken(admin, post("/api/v1/items/" + item + "/cancel"), null).andReturn().getResponse()
                        .getStatus(),
                () -> withToken(jorge, patch("/api/v1/items/" + item + "/status"),
                        Map.of("from", "IN_PREPARATION", "to", "READY")).andReturn().getResponse().getStatus());
        assertThat(statuses.get(0)).isEqualTo(200);
        assertThat(statuses.get(1)).isIn(200, 409);
        assertThat(statusOf(item)).isEqualTo("CANCELLED");
        as("laura", get("/api/v1/notifications"), null).andExpect(jsonPath("$", hasSize(0)));
        as("laura", get("/api/v1/waiter/ready-items"), null).andExpect(jsonPath("$", hasSize(0)));
    }

    /** Lanza las dos llamadas a la vez y devuelve sus códigos HTTP en el mismo orden. */
    private List<Integer> race(Callable<Integer> first, Callable<Integer> second) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (Callable<Integer> call : List.of(first, second)) {
                results.add(pool.submit(() -> {
                    start.await();
                    return call.call();
                }));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : results) {
                statuses.add(f.get());
            }
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }
}
