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

/** T8b Unidad 1 (E6-6): resumen COMMAND_COMPLETE, su ciclo de vida, su recuperación y la concurrencia. */
class CommandCompleteIntegrationTest extends RoleApiIntegrationTest {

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

    /** Envía una comanda con un plato por producto y devuelve los ids de los platos en el orden enviado. */
    private List<Long> send(String waiter, long account, String key, long... products) throws Exception {
        List<Map<String, Object>> lines = new ArrayList<>();
        for (long product : products) {
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("productId", product);
            line.put("quantity", 1);
            lines.add(line);
        }
        MockHttpServletRequestBuilder request = post(ACCOUNTS + "/" + account + "/commands")
                .header("Idempotency-Key", key);
        var items = json.readTree(as(waiter, request, Map.of("items", lines)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("items");
        List<Long> ids = new ArrayList<>();
        items.forEach(i -> ids.add(i.get("id").asLong()));
        return ids;
    }

    private ResultActions move(String user, long item, String from, String to) throws Exception {
        return as(user, patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to));
    }

    private void ready(long item) throws Exception {
        move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        move("jorge", item, "IN_PREPARATION", "READY").andExpect(status().isOk());
    }

    private void deliver(long item) throws Exception {
        move("laura", item, "READY", "DELIVERED").andExpect(status().isOk());
    }

    private long summaries() {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM notification WHERE kind = 'COMMAND_COMPLETE'",
                Long.class);
    }

    private String summaryStatus() {
        return jdbcTemplate.queryForObject("SELECT status FROM notification WHERE kind = 'COMMAND_COMPLETE'",
                String.class);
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

    @Test
    @DisplayName("S17 se crea una sola vez cuando los 2 platos de la comanda quedan READY, no antes")
    void createdOnceWhenAllReady() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        assertThat(summaries()).isZero();
        ready(items.get(1));
        assertThat(summaries()).isEqualTo(1);
        assertThat(summaryStatus()).isEqualTo("CREATED");
        assertThat(jdbcTemplate.queryForObject("SELECT recipient_id = (SELECT id FROM app_user WHERE username = 'laura')"
                + " FROM notification WHERE kind = 'COMMAND_COMPLETE'", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("S17 la venta directa cuenta como lista: plato de cocina + directo completan la comanda al pasar el plato a READY")
    void directItemCountsAsReady() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, drink);
        assertThat(summaries()).isZero();
        ready(items.get(0));
        assertThat(summaries()).isEqualTo(1);
    }

    @Test
    @DisplayName("S17 una comanda de un solo plato o solo de venta directa no genera resumen")
    void noSummaryForSingleOrDirectOnly() throws Exception {
        ready(send("laura", lauraAccount, "k1", dish).get(0));
        send("laura", lauraAccount, "k2", drink);
        assertThat(summaries()).isZero();
    }

    @Test
    @DisplayName("S17 al cancelar un plato PENDING quedan 2 activos todos READY: se genera el resumen; el cancelado se excluye")
    void cancelTriggersEvaluation() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish, drink);
        ready(items.get(0));
        assertThat(summaries()).isZero();
        as("laura", post("/api/v1/items/" + items.get(1) + "/cancel"), null).andExpect(status().isOk());
        assertThat(summaries()).isEqualTo(1);
    }

    @Test
    @DisplayName("S17 si al cancelar queda un solo plato activo no se genera resumen")
    void cancelLeavingOneActiveDoesNotCreate() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        as("laura", post("/api/v1/items/" + items.get(1) + "/cancel"), null).andExpect(status().isOk());
        assertThat(summaries()).isZero();
    }

    @Test
    @DisplayName("S17 pasa a ATTENDED cuando todos los platos activos están DELIVERED, no antes")
    void attendedWhenAllDelivered() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        ready(items.get(1));
        deliver(items.get(0));
        assertThat(summaryStatus()).isEqualTo("CREATED");
        deliver(items.get(1));
        assertThat(summaryStatus()).isEqualTo("ATTENDED");
        assertThat(summaries()).isEqualTo(1);
    }

    @Test
    @DisplayName("S17 GET /notifications devuelve el resumen con kind, campos de plato nulos y sequence; el plato no lleva sequence")
    void listIncludesSummary() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        ready(items.get(1));
        as("laura", get("/api/v1/notifications"), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[?(@.kind == 'COMMAND_COMPLETE')].commandId").isNotEmpty())
                .andExpect(jsonPath("$[?(@.kind == 'COMMAND_COMPLETE')].sequence").value(1))
                .andExpect(jsonPath("$[?(@.kind == 'COMMAND_COMPLETE')].table").value(4))
                .andExpect(jsonPath("$[?(@.kind == 'COMMAND_COMPLETE')].itemId",
                        org.hamcrest.Matchers.contains(org.hamcrest.Matchers.nullValue())))
                .andExpect(jsonPath("$[?(@.kind == 'COMMAND_COMPLETE')].product",
                        org.hamcrest.Matchers.contains(org.hamcrest.Matchers.nullValue())))
                .andExpect(jsonPath("$[?(@.kind == 'ITEM_READY')].sequence").isEmpty());
        as("pedro", get("/api/v1/notifications"), null).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    @DisplayName("S17 el resumen sigue en GET /notifications aunque un plato de la comanda se entregue o se cancele (sin join que lo excluya)")
    void summarySurvivesItemChanges() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        ready(items.get(1));
        deliver(items.get(0));
        as("laura", get("/api/v1/notifications?status=CREATED,RECEIVED"), null)
                .andExpect(jsonPath("$[?(@.kind == 'COMMAND_COMPLETE')]", hasSize(1)));
    }

    @Test
    @DisplayName("S17 POST received funciona para el resumen: CREATED → RECEIVED; una ajena es 404")
    void markSummaryReceived() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        ready(items.get(1));
        long id = jdbcTemplate.queryForObject("SELECT id FROM notification WHERE kind = 'COMMAND_COMPLETE'",
                Long.class);
        as("laura", post("/api/v1/notifications/" + id + "/received"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RECEIVED")).andExpect(jsonPath("$.kind").value("COMMAND_COMPLETE"));
        as("pedro", post("/api/v1/notifications/" + id + "/received"), null).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("S17 el mesero responsable recibe command.complete por SSE con id = eventSeq; otro mesero y el cajero no")
    void summaryGoesToResponsibleWaiter() throws Exception {
        MvcResult laura = openStream("laura", null);
        MvcResult pedro = openStream("pedro", null);
        MvcResult camila = openStream("camila", null);
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        ready(items.get(1));
        long eventSeq = jdbcTemplate.queryForObject("SELECT event_seq FROM notification WHERE kind = 'COMMAND_COMPLETE'",
                Long.class);
        assertThat(content(laura)).contains("event:command.complete").contains("id:" + eventSeq)
                .contains("\"table\":4").contains("\"sequence\":1").contains("\"accountId\":" + lauraAccount)
                .contains("\"notificationId\":");
        assertThat(content(pedro)).doesNotContain("command.complete");
        assertThat(content(camila)).doesNotContain("command.complete");
    }

    @Test
    @DisplayName("S17 Last-Event-ID reenvía el resumen perdido, ordenado por eventSeq junto a los item.ready")
    void replayIncludesSummaryInEventSeqOrder() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        ready(items.get(0));
        long firstSeq = jdbcTemplate.queryForObject("SELECT min(event_seq) FROM notification", Long.class);
        ready(items.get(1));
        String replayed = content(openStream("laura", String.valueOf(firstSeq)));
        int secondItem = replayed.indexOf("event:item.ready");
        int summary = replayed.indexOf("event:command.complete");
        assertThat(secondItem).isNotNegative();
        assertThat(summary).isGreaterThan(secondItem);
        assertThat(replayed.indexOf("id:" + firstSeq)).isNegative();
    }

    @Test
    @DisplayName("S17 dos platos que pasan a READY a la vez producen exactamente un resumen (bloqueo de comanda)")
    void simultaneousReadyCreatesExactlyOneSummary() throws Exception {
        List<Long> items = send("laura", lauraAccount, "k1", dish, dish);
        for (long item : items) {
            move("jorge", item, "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        }
        String jorge = login("jorge");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (long item : items) {
                results.add(pool.submit(() -> {
                    start.await();
                    return withToken(jorge, patch("/api/v1/items/" + item + "/status"),
                            Map.of("from", "IN_PREPARATION", "to", "READY")).andReturn().getResponse().getStatus();
                }));
            }
            start.countDown();
            for (Future<Integer> f : results) {
                assertThat(f.get()).isEqualTo(200);
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(summaries()).isEqualTo(1);
    }
}
