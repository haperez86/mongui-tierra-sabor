package co.mongui.gestion.notifications.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.notifications.application.StreamHub;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;

/** E6-1, E6-2 y E6-4: notificación por plato, recuperación del mesero, "Listos" y canal SSE con Last-Event-ID. */
class NotificationIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";

    @Autowired
    private StreamHub hub;

    private long dish;
    private long drink;
    private long lauraAccount;
    private long pedroAccount;

    @BeforeEach
    void seed() throws Exception {
        users.create("pedro", "Pedro Mesero", "pedro123", Role.WAITER);
        long category = idOf(as("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        dish = idOf(as("admin", post("/api/v1/products"), product("Sopa", category, 4000, "DISH")));
        drink = idOf(as("admin", post("/api/v1/products"), product("Jugo", category, 3000, "DIRECT")));
        long table1 = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 4)));
        long table2 = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 5, "capacity", 4)));
        lauraAccount = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", table1)));
        pedroAccount = idOf(as("pedro", post(ACCOUNTS), Map.of("tableId", table2)));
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

    private long sendDish(String waiter, long account, String key, long product, String note) throws Exception {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", product);
        line.put("quantity", 1);
        line.put("note", note);
        MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + account + "/commands")
                .header("Idempotency-Key", key);
        return json.readTree(as(waiter, request, Map.of("items", List.of(line))).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("items").get(0).get("id").asLong();
    }

    private ResultActions move(String user, long item, String from, String to) throws Exception {
        return as(user, patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to));
    }

    /** Lleva un plato de cocina a READY y devuelve el cuerpo de la respuesta. */
    private String ready(long item) throws Exception {
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        return move("jorge", item, "IN_PREPARATION", "READY").andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString();
    }

    private long count(String sql) {
        return jdbcTemplate.queryForObject(sql, Long.class);
    }

    private String notificationStatus(long item) {
        return jdbcTemplate.queryForObject("SELECT status FROM notification WHERE command_item_id = ?", String.class,
                item);
    }

    private MvcResult openStream(String user, String lastEventId) throws Exception {
        MockHttpServletRequestBuilder request = get("/api/v1/stream").accept(MediaType.TEXT_EVENT_STREAM);
        if (lastEventId != null) {
            request.header("Last-Event-ID", lastEventId);
        }
        return as(user, request, null).andExpect(request().asyncStarted()).andReturn();
    }

    private static String content(MvcResult stream) throws Exception {
        return stream.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    // ---- E6-1 creación de la notificación

    @Test
    @DisplayName("S4 CA-07 RN-05 al pasar a READY se crea una notificación CREATED para el responsable y el PATCH la devuelve")
    void readyCreatesOneNotification() throws Exception {
        long item = sendDish("laura", lauraAccount, "k1", dish, "sin sal");
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk())
                .andExpect(jsonPath("$.notification").doesNotExist());
        assertThat(count("SELECT count(*) FROM notification")).isZero();

        move("jorge", item, "IN_PREPARATION", "READY").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("READY")).andExpect(jsonPath("$.notification.id").isNumber())
                .andExpect(jsonPath("$.notification.status").value("CREATED"))
                .andExpect(jsonPath("$.notification.eventSeq").isNumber())
                .andExpect(jsonPath("$.notification.recipient").value("Laura Gómez"));
        assertThat(count("SELECT count(*) FROM notification")).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("SELECT recipient_id FROM notification", Long.class))
                .isEqualTo(jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'laura'", Long.class));
        assertThat(jdbcTemplate.queryForObject("SELECT kind FROM notification", String.class)).isEqualTo("ITEM_READY");
    }

    @Test
    @DisplayName("S4 DP-02 un plato de venta directa nace READY y no genera notificación")
    void directItemHasNoNotification() throws Exception {
        sendDish("laura", lauraAccount, "k1", drink, null);
        assertThat(count("SELECT count(*) FROM notification")).isZero();
    }

    @Test
    @DisplayName("S4 CA-08 dos cocineros simultáneos pasan el mismo plato a READY: una sola notificación, una respuesta 409")
    void simultaneousReadyCreatesOneNotification() throws Exception {
        long item = sendDish("laura", lauraAccount, "k1", dish, null);
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        String jorge = login("jorge");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Integer> statuses = new ArrayList<>();
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    return withToken(jorge, patch("/api/v1/items/" + item + "/status"),
                            Map.of("from", "IN_PREPARATION", "to", "READY")).andReturn().getResponse().getStatus();
                }));
            }
            start.countDown();
            for (Future<Integer> f : results) {
                statuses.add(f.get());
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        assertThat(count("SELECT count(*) FROM notification")).isEqualTo(1);
    }

    @Test
    @DisplayName("S4 RN-05 si la notificación no se puede crear, el plato no cambia de estado (misma transacción)")
    void notificationAndStateAreAtomic() throws Exception {
        long item = sendDish("laura", lauraAccount, "k1", dish, null);
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        // Una notificación ya existente para el plato hace fallar la restricción de unicidad al crear la nueva.
        jdbcTemplate.update("INSERT INTO notification (kind, command_item_id, command_id, recipient_id, payload, "
                + "created_at) SELECT 'ITEM_READY', i.id, i.command_id, 1, '{}', now() FROM command_item i "
                + "WHERE i.id = ?", item);
        int httpStatus = move("jorge", item, "IN_PREPARATION", "READY").andReturn().getResponse().getStatus();
        assertThat(httpStatus).isNotEqualTo(200);
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM command_item WHERE id = ?", String.class, item))
                .isEqualTo("IN_PREPARATION");
        assertThat(count("SELECT count(*) FROM notification")).isEqualTo(1);
    }

    @Test
    @DisplayName("S4 CA-10 al entregar el plato su notificación pasa a ATTENDED y deja de estar pendiente")
    void deliveryAttendsNotification() throws Exception {
        long item = sendDish("laura", lauraAccount, "k1", dish, null);
        ready(item);
        move("laura", item, "READY", "DELIVERED").andExpect(status().isOk());
        assertThat(notificationStatus(item)).isEqualTo("ATTENDED");
        assertThat(jdbcTemplate.queryForObject("SELECT attended_at IS NOT NULL FROM notification", Boolean.class))
                .isTrue();
        as("laura", get("/api/v1/notifications"), null).andExpect(jsonPath("$", hasSize(0)));
        as("laura", get("/api/v1/notifications?status=ATTENDED"), null).andExpect(jsonPath("$", hasSize(1)));
        as("laura", get("/api/v1/waiter/ready-items"), null).andExpect(jsonPath("$", hasSize(0)));
    }

    // ---- E6-4 recuperación

    @Test
    @DisplayName("S4 GET /notifications: el mesero ve solo las suyas, con mesa, plato y observación; el filtro por estado funciona")
    void listOwnNotifications() throws Exception {
        long mine = sendDish("laura", lauraAccount, "k1", dish, "sin sal");
        long theirs = sendDish("pedro", pedroAccount, "k2", dish, null);
        ready(mine);
        ready(theirs);
        as("laura", get("/api/v1/notifications"), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].kind").value("ITEM_READY")).andExpect(jsonPath("$[0].status").value("CREATED"))
                .andExpect(jsonPath("$[0].itemId").value(mine)).andExpect(jsonPath("$[0].table").value(4))
                .andExpect(jsonPath("$[0].product").value("Sopa")).andExpect(jsonPath("$[0].quantity").value(1))
                .andExpect(jsonPath("$[0].note").value("sin sal")).andExpect(jsonPath("$[0].eventSeq").isNumber())
                .andExpect(jsonPath("$[0].readyAt").exists());
        as("pedro", get("/api/v1/notifications"), null).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].itemId").value(theirs)).andExpect(jsonPath("$[0].table").value(5));
        as("laura", get("/api/v1/notifications?status=RECEIVED"), null).andExpect(jsonPath("$", hasSize(0)));
        as("laura", get("/api/v1/notifications?status=CREATED,RECEIVED"), null).andExpect(jsonPath("$", hasSize(1)));
        as("laura", get("/api/v1/notifications?status=BOGUS"), null).andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("S16 RN-09 un plato READY cancelado no aparece en notificaciones pendientes ni en Listos, sin pasar a ATTENDED")
    void cancelledItemIsExcluded() throws Exception {
        long item = sendDish("laura", lauraAccount, "k1", dish, null);
        ready(item);
        // La cancelación llega con T7: aquí se fija el estado en base para comprobar la exclusión.
        jdbcTemplate.update("UPDATE command_item SET status = 'CANCELLED', cancelled_at = now() WHERE id = ?", item);
        as("laura", get("/api/v1/notifications"), null).andExpect(jsonPath("$", hasSize(0)));
        as("laura", get("/api/v1/waiter/ready-items"), null).andExpect(jsonPath("$", hasSize(0)));
        assertThat(notificationStatus(item)).isEqualTo("CREATED");
    }

    @Test
    @DisplayName("S4 POST received: CREATED → RECEIVED; repetirla no cambia nada; una ajena es 404; ATTENDED no retrocede")
    void markReceived() throws Exception {
        long item = sendDish("laura", lauraAccount, "k1", dish, null);
        long notification = json.readTree(ready(item)).get("notification").get("id").asLong();
        String url = "/api/v1/notifications/" + notification + "/received";
        as("laura", post(url), null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RECEIVED"));
        assertThat(jdbcTemplate.queryForObject("SELECT received_at IS NOT NULL FROM notification", Boolean.class))
                .isTrue();
        as("laura", post(url), null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RECEIVED"));
        as("pedro", post(url), null).andExpect(status().isNotFound());
        as("jorge", post(url), null).andExpect(status().isForbidden());
        as("laura", post("/api/v1/notifications/999999/received"), null).andExpect(status().isNotFound());
        as("laura", get("/api/v1/notifications?status=RECEIVED"), null).andExpect(jsonPath("$", hasSize(1)));

        move("laura", item, "READY", "DELIVERED").andExpect(status().isOk());
        as("laura", post(url), null).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ATTENDED"));
    }

    @Test
    @DisplayName("S4 E6-4 Listos: platos READY sin entregar de sus cuentas (también los de venta directa), sin los de otro mesero")
    void readyItems() throws Exception {
        long mine = sendDish("laura", lauraAccount, "k1", dish, "sin sal");
        long direct = sendDish("laura", lauraAccount, "k2", drink, null);
        long delivered = sendDish("laura", lauraAccount, "k3", dish, null);
        long theirs = sendDish("pedro", pedroAccount, "k4", dish, null);
        sendDish("laura", lauraAccount, "k5", dish, null); // sigue PENDING: no está listo
        ready(mine);
        ready(delivered);
        move("laura", delivered, "READY", "DELIVERED").andExpect(status().isOk());
        ready(theirs);
        as("laura", get("/api/v1/waiter/ready-items"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2))).andExpect(jsonPath("$[?(@.itemId == " + mine + ")].product").value("Sopa"))
                .andExpect(jsonPath("$[?(@.itemId == " + mine + ")].notificationStatus").value("CREATED"))
                .andExpect(jsonPath("$[?(@.itemId == " + mine + ")].table").value(4))
                .andExpect(jsonPath("$[?(@.itemId == " + direct + ")].product").value("Jugo"))
                .andExpect(jsonPath("$[?(@.itemId == " + direct + ")].notificationId",
                        org.hamcrest.Matchers.contains(org.hamcrest.Matchers.nullValue())))
                .andExpect(jsonPath("$[?(@.itemId == " + direct + ")].notificationStatus",
                        org.hamcrest.Matchers.contains(org.hamcrest.Matchers.nullValue())));
        as("pedro", get("/api/v1/waiter/ready-items"), null).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].itemId").value(theirs));
    }

    // ---- E6-2 canal SSE

    @Test
    @DisplayName("S4 CA-09 el mesero responsable recibe item.ready con id = eventSeq; otro mesero y el cajero no")
    void waiterReceivesItemReadyOnStream() throws Exception {
        MvcResult laura = openStream("laura", null);
        MvcResult pedro = openStream("pedro", null);
        MvcResult camila = openStream("camila", null);
        long item = sendDish("laura", lauraAccount, "k1", dish, "sin sal");
        long eventSeq = json.readTree(ready(item)).get("notification").get("eventSeq").asLong();

        assertThat(content(laura)).contains("retry:3000").contains("event:item.ready").contains("id:" + eventSeq)
                .contains("\"itemId\":" + item).contains("\"table\":4").contains("\"product\":\"Sopa\"")
                .contains("\"note\":\"sin sal\"").contains("\"notificationId\":");
        assertThat(content(pedro)).doesNotContain("item.ready");
        assertThat(content(camila)).doesNotContain("item.ready").doesNotContain("kds.");
    }

    @Test
    @DisplayName("S4 cocina y administrador reciben kds.item.updated; cocina recibe kds.command.created sin precios; el mesero ninguno de los dos")
    void kitchenEventsGoToKitchenRoles() throws Exception {
        MvcResult kitchen = openStream("jorge", null);
        MvcResult admin = openStream("admin", null);
        MvcResult waiter = openStream("laura", null);
        long item = sendDish("laura", lauraAccount, "k1", dish, "sin sal");
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());

        assertThat(content(kitchen)).contains("event:kds.command.created").contains("\"sequence\":1")
                .contains("\"table\":4").contains("\"product\":\"Sopa\"").contains("\"note\":\"sin sal\"")
                .doesNotContain("price").doesNotContain("4000").contains("event:kds.item.updated")
                .contains("\"status\":\"IN_PREPARATION\"");
        assertThat(content(admin)).contains("event:kds.item.updated").doesNotContain("kds.command.created");
        assertThat(content(waiter)).doesNotContain("kds.");
    }

    @Test
    @DisplayName("S4 una comanda solo de venta directa no genera kds.command.created")
    void directOnlyCommandSendsNoKitchenEvent() throws Exception {
        MvcResult kitchen = openStream("jorge", null);
        sendDish("laura", lauraAccount, "k1", drink, null);
        assertThat(content(kitchen)).doesNotContain("kds.command.created");
    }

    @Test
    @DisplayName("S4 CA-09 FA-04 un cambio rechazado (STALE_STATE) no emite ningún evento")
    void rejectedChangeEmitsNothing() throws Exception {
        long item = sendDish("laura", lauraAccount, "k1", dish, null);
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        MvcResult waiter = openStream("laura", null);
        MvcResult kitchen = openStream("jorge", null);
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isConflict());
        assertThat(content(waiter)).doesNotContain("event:");
        assertThat(content(kitchen)).doesNotContain("event:");
    }

    @Test
    @DisplayName("S4 CA-09 Last-Event-ID: al reconectar el mesero recibe solo lo posterior, sin atender y sin platos cancelados")
    void replayAfterLastEventId() throws Exception {
        long first = sendDish("laura", lauraAccount, "k1", dish, null);
        long second = sendDish("laura", lauraAccount, "k2", dish, null);
        long third = sendDish("laura", lauraAccount, "k3", dish, null);
        long fourth = sendDish("laura", lauraAccount, "k4", dish, null);
        long firstSeq = json.readTree(ready(first)).get("notification").get("eventSeq").asLong();
        ready(second);
        ready(third);
        ready(fourth);
        move("laura", second, "READY", "DELIVERED").andExpect(status().isOk()); // ATTENDED: no se reenvía
        jdbcTemplate.update("UPDATE command_item SET status = 'CANCELLED', cancelled_at = now() WHERE id = ?", third);

        String replayed = content(openStream("laura", String.valueOf(firstSeq)));
        assertThat(replayed).contains("\"itemId\":" + fourth).doesNotContain("\"itemId\":" + first)
                .doesNotContain("\"itemId\":" + second).doesNotContain("\"itemId\":" + third);
        assertThat(replayed.split("event:item.ready", -1)).hasSize(2);

        // Un Last-Event-ID que no es numérico se ignora: el canal abre igual, sin reenviar nada.
        assertThat(content(openStream("laura", "abc"))).contains("retry:3000").doesNotContain("item.ready");
        // Sin Last-Event-ID tampoco hay reenvío: el cliente se pone al día con GET /notifications.
        assertThat(content(openStream("laura", null))).doesNotContain("item.ready");
    }

    @Test
    @DisplayName("M1 al desactivar a un usuario sus canales abiertos se cierran y los de los demás siguen")
    void deactivatingAUserClosesItsStreams() throws Exception {
        long pedro = jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'pedro'", Long.class);
        openStream("pedro", null);
        openStream("pedro", null);
        openStream("laura", null);
        assertThat(hub.subscriberCount()).isEqualTo(3);

        as("admin", patch("/api/v1/users/" + pedro + "/active"), Map.of("active", false)).andExpect(status().isOk());

        assertThat(hub.subscriberCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("S4 el canal exige sesión")
    void streamRequiresAuthentication() throws Exception {
        anonymous(get("/api/v1/stream").accept(MediaType.TEXT_EVENT_STREAM), null).andExpect(status().isUnauthorized());
    }
}
