package co.mongui.gestion.accounts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;

import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;

/**
 * D1: cancelar un plato con inventario controlado repone las existencias y guarda el movimiento SALE_REVERSAL en
 * PostgreSQL de verdad. Antes de V17 la columna {@code inventory_movement.type} era varchar(12) y 'SALE_REVERSAL'
 * (13 caracteres) no cabía: la cancelación fallaba con un 409 engañoso y las pruebas con mocks no lo veían.
 */
class ItemCancelStockIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";

    private long papa;
    private long gaseosa;
    private long dish;
    private long drink;
    private long account;

    @BeforeEach
    void seed() throws Exception {
        users.create("pedro", "Pedro Mesero", "pedro123", Role.WAITER);
        long category = idOf(as("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        papa = idOf(as("admin", post("/api/v1/inventory/items"), inventoryItem("Papa", "INGREDIENT", "GRAM", "g", "G")));
        gaseosa = idOf(as("admin", post("/api/v1/inventory/items"),
                inventoryItem("Gaseosa", "BEVERAGE", "UNIT", "unidad", "UNIT")));
        entry(papa, 1000, "G");
        entry(gaseosa, 10, "UNIT");
        dish = idOf(as("admin", post("/api/v1/products"), product("Papas fritas", category, 8000, "DISH")));
        drink = idOf(as("admin", post("/api/v1/products"), product("Gaseosa", category, 4000, "DIRECT")));
        link(dish, papa, 150);
        link(drink, gaseosa, 1);
        long table = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 4)));
        account = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", table)));
    }

    private static Map<String, Object> inventoryItem(String name, String itemType, String unitType, String unit,
            String minStockUnit) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("itemType", itemType);
        body.put("unitType", unitType);
        body.put("unit", unit);
        body.put("minStock", 0);
        body.put("minStockUnit", minStockUnit);
        return body;
    }

    private static Map<String, Object> product(String name, long categoryId, long price, String kind) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("categoryId", categoryId);
        body.put("price", price);
        body.put("kind", kind);
        return body;
    }

    private void entry(long item, int quantity, String unit) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "ENTRY");
        body.put("quantity", quantity);
        body.put("unit", unit);
        body.put("reasonCode", "OTHER");
        body.put("reason", "Stock inicial");
        as("admin", post("/api/v1/inventory/items/" + item + "/movements"), body).andExpect(status().isCreated());
    }

    private void link(long product, long item, int unitsPerSale) throws Exception {
        as("admin", put("/api/v1/inventory/product-links/" + product),
                Map.of("inventoryItemId", item, "unitsPerSale", unitsPerSale)).andExpect(status().isOk());
    }

    private long idOf(ResultActions result) throws Exception {
        return json.readTree(result.andExpect(status().is2xxSuccessful()).andReturn().getResponse()
                .getContentAsString()).get("id").asLong();
    }

    /** Envía una comanda de {@code quantity} unidades del producto y devuelve el id del plato. */
    private long send(String key, long product, int quantity) throws Exception {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", product);
        line.put("quantity", quantity);
        return json.readTree(as("laura", post(ACCOUNTS + "/" + account + "/commands").header("Idempotency-Key", key),
                Map.of("items", List.of(line))).andExpect(status().isCreated()).andReturn().getResponse()
                .getContentAsString()).get("items").get(0).get("id").asLong();
    }

    private void move(long item, String from, String to) throws Exception {
        as("jorge", patch("/api/v1/items/" + item + "/status"), Map.of("from", from, "to", to))
                .andExpect(status().isOk());
    }

    private long onHand(long item) {
        return jdbcTemplate.queryForObject("SELECT quantity_on_hand FROM inventory_item WHERE id = ?", Long.class,
                item);
    }

    private List<String> ledger(long commandItem) {
        return jdbcTemplate.query("""
                SELECT type || ' ' || trim_scale(quantity_change) || ' -> ' || trim_scale(quantity_after)
                FROM inventory_movement WHERE command_item_id = ? ORDER BY id
                """, (rs, i) -> rs.getString(1), commandItem);
    }

    private long reversals() {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_movement WHERE type = 'SALE_REVERSAL'",
                Long.class);
    }

    @Test
    @DisplayName("D1 el mesero cancela un plato PENDING con inventario: 200, se guarda SALE_REVERSAL y la existencia vuelve a 1000")
    void cancelPendingRestoresExactlyWhatWasDeducted() throws Exception {
        long item = send("k1", dish, 2);
        assertThat(onHand(papa)).isEqualTo(700);

        as("laura", post("/api/v1/items/" + item + "/cancel"), null).andExpect(status().isOk());

        assertThat(onHand(papa)).isEqualTo(1000);
        assertThat(ledger(item)).containsExactly("SALE -300 -> 700", "SALE_REVERSAL 300 -> 1000");
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM command_item WHERE id = ?", String.class, item))
                .isEqualTo("CANCELLED");
    }

    @Test
    @DisplayName("D1 el administrador cancela una bebida directa lista y sin entregar: repone las unidades")
    void adminCancelsAnUndeliveredDirectDrinkAndItIsRestored() throws Exception {
        long item = send("k1", drink, 3);
        assertThat(onHand(gaseosa)).isEqualTo(7);

        as("admin", post("/api/v1/items/" + item + "/cancel"), null).andExpect(status().isOk());

        assertThat(onHand(gaseosa)).isEqualTo(10);
        assertThat(ledger(item)).containsExactly("SALE -3 -> 7", "SALE_REVERSAL 3 -> 10");
    }

    @Test
    @DisplayName("D2 un plato de cocina en preparación o listo se cancela sin reponer: ya consumió los ingredientes")
    void kitchenDishPastPendingIsCancelledWithoutRestock() throws Exception {
        long inPreparation = send("k1", dish, 1);
        long ready = send("k2", dish, 1);
        assertThat(onHand(papa)).isEqualTo(700);
        move(inPreparation, "PENDING", "IN_PREPARATION");
        move(ready, "PENDING", "IN_PREPARATION");
        move(ready, "IN_PREPARATION", "READY");

        as("admin", post("/api/v1/items/" + inPreparation + "/cancel"), null).andExpect(status().isOk());
        as("admin", post("/api/v1/items/" + ready + "/cancel"), null).andExpect(status().isOk());

        assertThat(onHand(papa)).isEqualTo(700);
        assertThat(reversals()).isZero();
        assertThat(ledger(inPreparation)).containsExactly("SALE -150 -> 850");
    }

    @Test
    @DisplayName("D1 seis cancelaciones simultáneas del mismo plato: una 200, el resto 403, y la reposición ocurre una sola vez")
    void concurrentCancelsRestoreExactlyOnce() throws Exception {
        long item = send("k1", dish, 2);
        assertThat(onHand(papa)).isEqualTo(700);
        String admin = login("admin");
        List<Callable<Integer>> calls = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            calls.add(() -> withToken(admin, post("/api/v1/items/" + item + "/cancel"), null).andReturn().getResponse()
                    .getStatus());
        }

        List<Integer> statuses = race(calls);

        assertThat(statuses.stream().filter(s -> s == 200).count()).isEqualTo(1);
        assertThat(statuses.stream().filter(s -> s == 403).count()).isEqualTo(5);
        assertThat(onHand(papa)).isEqualTo(1000);
        assertThat(reversals()).isEqualTo(1);
        assertThat(ledger(item)).containsExactly("SALE -300 -> 700", "SALE_REVERSAL 300 -> 1000");
    }

    @Test
    @DisplayName("D1 la columna inventory_movement.type admite el nombre más largo de MovementType (V17)")
    void movementTypeColumnFitsEveryMovementType() {
        int longest = Arrays.stream(MovementType.values()).mapToInt(t -> t.name().length()).max().orElseThrow();
        Integer length = jdbcTemplate.queryForObject("""
                SELECT character_maximum_length FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = 'inventory_movement' AND column_name = 'type'
                """, Integer.class);
        assertThat(length).isGreaterThanOrEqualTo(longest);
    }

    /** Lanza todas las llamadas a la vez y devuelve sus códigos HTTP. */
    private List<Integer> race(List<Callable<Integer>> calls) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(calls.size());
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (Callable<Integer> call : calls) {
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
