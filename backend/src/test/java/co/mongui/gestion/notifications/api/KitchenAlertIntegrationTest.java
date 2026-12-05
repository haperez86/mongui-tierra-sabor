package co.mongui.gestion.notifications.api;

import static org.assertj.core.api.Assertions.assertThat;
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

/** T8b Unidad 2 (E6-5): estado de la alerta en el tablero de cocina y su comunicación por kds.item.updated. */
class KitchenAlertIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final String BOARD = "/api/v1/kitchen/board";

    @Autowired
    private StreamHub hub;

    private long dish;
    private long drink;
    private long account;

    @BeforeEach
    void seed() throws Exception {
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

    private List<Long> send(String key, long... products) throws Exception {
        List<Map<String, Object>> lines = new ArrayList<>();
        for (long product : products) {
            lines.add(Map.of("productId", product, "quantity", 1));
        }
        var items = json.readTree(as("laura", post(ACCOUNTS + "/" + account + "/commands")
                .header("Idempotency-Key", key), Map.of("items", lines)).andExpect(status().isCreated()).andReturn()
                .getResponse().getContentAsString()).get("items");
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

    private long notificationOf(long item) {
        return jdbcTemplate.queryForObject("SELECT id FROM notification WHERE command_item_id = ?", Long.class, item);
    }

    private ResultActions received(String user, long notification) throws Exception {
        return as(user, post("/api/v1/notifications/" + notification + "/received"), null);
    }

    private MvcResult openStream(String user) throws Exception {
        return as(user, get("/api/v1/stream").accept(MediaType.TEXT_EVENT_STREAM), null)
                .andExpect(request().asyncStarted()).andReturn();
    }

    private static String content(MvcResult stream) throws Exception {
        return stream.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private static int occurrences(String text, String part) {
        return text.split(java.util.regex.Pattern.quote(part), -1).length - 1;
    }

    private static String item(long id, String field) {
        return "$.tickets[0].items[?(@.id == " + id + ")]." + field;
    }

    @Test
    @DisplayName("S17 el tablero muestra alert {status, recipient} solo en los platos READY con notificación; en los demás el campo falta")
    void boardShowsAlertOnlyOnReadyItems() throws Exception {
        List<Long> items = send("k1", dish, dish, dish, drink);
        ready(items.get(0));
        move("jorge", items.get(1), "PENDING", "IN_PREPARATION").andExpect(status().isOk());
        as("jorge", get(BOARD), null).andExpect(status().isOk())
                .andExpect(jsonPath(item(items.get(0), "status")).value("READY"))
                .andExpect(jsonPath(item(items.get(0), "alert.status")).value("CREATED"))
                .andExpect(jsonPath(item(items.get(0), "alert.recipient")).value("Laura Gómez"))
                .andExpect(jsonPath(item(items.get(1), "alert")).isEmpty())
                .andExpect(jsonPath(item(items.get(2), "alert")).isEmpty())
                .andExpect(jsonPath("$.tickets[0].items.length()").value(3));
        // El administrador también lee el tablero y ve el mismo estado.
        as("admin", get(BOARD), null).andExpect(jsonPath(item(items.get(0), "alert.status")).value("CREATED"));
    }

    @Test
    @DisplayName("S17 al confirmarse la recepción el tablero pasa a RECEIVED (recuperación desde la base de datos, sin SSE)")
    void boardRecoversReceivedFromDatabase() throws Exception {
        long item = send("k1", dish).get(0);
        ready(item);
        received("laura", notificationOf(item)).andExpect(status().isOk());
        as("jorge", get(BOARD), null).andExpect(jsonPath(item(item, "alert.status")).value("RECEIVED"))
                .andExpect(jsonPath(item(item, "alert.recipient")).value("Laura Gómez"));
    }

    @Test
    @DisplayName("S17 al entregarse el plato sale del tablero, y con él su alerta")
    void deliveredItemLeavesBoard() throws Exception {
        long item = send("k1", dish).get(0);
        ready(item);
        move("laura", item, "READY", "DELIVERED").andExpect(status().isOk());
        as("jorge", get(BOARD), null).andExpect(jsonPath("$.tickets.length()").value(0));
    }

    @Test
    @DisplayName("S17 kds.item.updated de READY lleva alert CREATED con el mesero; solo cocina y administrador lo reciben")
    void readyEventCarriesAlert() throws Exception {
        MvcResult kitchen = openStream("jorge");
        MvcResult admin = openStream("admin");
        MvcResult waiter = openStream("laura");
        long item = send("k1", dish).get(0);
        ready(item);
        String text = content(kitchen);
        assertThat(text).contains("event:kds.item.updated").contains("\"status\":\"READY\"")
                .contains("\"alert\":{").contains("\"status\":\"CREATED\"").contains("\"recipient\":\"Laura Gómez\"");
        assertThat(content(admin)).contains("\"alert\":{").contains("\"status\":\"CREATED\"");
        assertThat(content(waiter)).doesNotContain("kds.");
        // Los eventos de preparación no llevan alerta.
        assertThat(text.substring(text.indexOf("\"status\":\"IN_PREPARATION\""),
                text.indexOf("\"status\":\"IN_PREPARATION\"") + 40)).doesNotContain("alert");
    }

    @Test
    @DisplayName("S17 CREATED → RECEIVED emite kds.item.updated con alert RECEIVED una sola vez; repetir la confirmación no emite nada")
    void receivedEmitsOnceAndRepeatEmitsNothing() throws Exception {
        long item = send("k1", dish).get(0);
        ready(item);
        MvcResult kitchen = openStream("jorge");
        long notification = notificationOf(item);
        received("laura", notification).andExpect(status().isOk());
        received("laura", notification).andExpect(status().isOk());
        received("laura", notification).andExpect(status().isOk());
        String text = content(kitchen);
        assertThat(occurrences(text, "event:kds.item.updated")).isEqualTo(1);
        assertThat(text).contains("\"itemId\":" + item).contains("\"status\":\"READY\"")
                .contains("\"status\":\"RECEIVED\"").contains("\"recipient\":\"Laura Gómez\"");
    }

    @Test
    @DisplayName("S17 una confirmación ajena (404) o la de un plato cancelado no emite evento de cocina")
    void noEventForForeignOrCancelled() throws Exception {
        long item = send("k1", dish).get(0);
        ready(item);
        long notification = notificationOf(item);
        MvcResult kitchen = openStream("jorge");
        received("jorge", notification).andExpect(status().isForbidden());
        jdbcTemplate.update("UPDATE command_item SET status = 'CANCELLED', cancelled_at = now() WHERE id = ?", item);
        received("laura", notification).andExpect(status().isOk());
        assertThat(content(kitchen)).doesNotContain("kds.item.updated");
    }

    @Test
    @DisplayName("S17 confirmar el resumen COMMAND_COMPLETE no emite kds.item.updated (no es una alerta de plato)")
    void commandCompleteReceivedEmitsNoKitchenEvent() throws Exception {
        List<Long> items = send("k1", dish, dish);
        ready(items.get(0));
        ready(items.get(1));
        long summary = jdbcTemplate.queryForObject("SELECT id FROM notification WHERE kind = 'COMMAND_COMPLETE'",
                Long.class);
        MvcResult kitchen = openStream("jorge");
        received("laura", summary).andExpect(status().isOk());
        assertThat(content(kitchen)).doesNotContain("kds.item.updated");
    }
}
