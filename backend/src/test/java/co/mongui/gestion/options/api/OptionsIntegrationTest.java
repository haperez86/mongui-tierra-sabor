package co.mongui.gestion.options.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;

import co.mongui.gestion.support.RoleApiIntegrationTest;

/**
 * Product options end to end on PostgreSQL (skipped without {@code DB_TEST_URL}): the three scenarios of the request
 * (soda flavour, beer brand, stuffed arepa type), frozen price, inventory per option and its reversal on cancel.
 */
class OptionsIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final String GROUPS = "/api/v1/option-groups";

    private long category;
    private long account;

    @BeforeEach
    void seed() throws Exception {
        category = idOf(as("admin", post("/api/v1/categories"), Map.of("name", "Carta")));
        long table = idOf(as("admin", post("/api/v1/tables"), Map.of("number", 4, "capacity", 4)));
        account = idOf(as("laura", post(ACCOUNTS), Map.of("tableId", table)));
    }

    // ---- helpers

    private long idOf(ResultActions result) throws Exception {
        return json.readTree(result.andExpect(status().is2xxSuccessful()).andReturn().getResponse()
                .getContentAsString()).get("id").asLong();
    }

    private long product(String name, long price, String kind, List<Long> groupIds) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("categoryId", category);
        body.put("price", price);
        body.put("kind", kind);
        body.put("optionGroupIds", groupIds);
        return idOf(as("admin", post("/api/v1/products"), body));
    }

    private long group(String name, boolean required, boolean multiple) throws Exception {
        return idOf(as("admin", post(GROUPS), Map.of("name", name, "required", required, "multiple", multiple)));
    }

    private long choice(long group, String name, long extra, Long itemId) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("extraPrice", extra);
        body.put("inventoryItemId", itemId);
        body.put("unitsPerSale", 1);
        String response = as("admin", post(GROUPS + "/" + group + "/choices"), body).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        var choices = json.readTree(response).get("choices");
        for (var c : choices) {
            if (c.get("name").asText().equals(name)) {
                return c.get("id").asLong();
            }
        }
        throw new AssertionError("choice not returned: " + name);
    }

    private long inventoryItem(String name, int onHand) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("itemType", "BEVERAGE");
        body.put("unitType", "UNIT");
        body.put("unit", "unidad");
        body.put("minStock", 0);
        body.put("minStockUnit", "UNIT");
        long item = idOf(as("admin", post("/api/v1/inventory/items"), body));
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("type", "ENTRY");
        entry.put("quantity", onHand);
        entry.put("unit", "UNIT");
        entry.put("reasonCode", "OTHER");
        entry.put("reason", "Stock inicial");
        as("admin", post("/api/v1/inventory/items/" + item + "/movements"), entry).andExpect(status().isCreated());
        return item;
    }

    private ResultActions send(String key, long product, int quantity, long... optionIds) throws Exception {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("productId", product);
        line.put("quantity", quantity);
        line.put("optionIds", java.util.Arrays.stream(optionIds).boxed().toList());
        return as("laura", post(ACCOUNTS + "/" + account + "/commands").header("Idempotency-Key", key),
                Map.of("items", List.of(line)));
    }

    private long onHand(long item) {
        return jdbcTemplate.queryForObject("SELECT quantity_on_hand FROM inventory_item WHERE id = ?", Long.class, item);
    }

    // ---- scenarios

    @Test
    @DisplayName("S8 Gaseosa: sabor obligatorio; sin opción 422 OPTION_REQUIRED; con Manzana descuenta la gaseosa de manzana, no la genérica")
    void sodaFlavourDeductsTheLinkedItem() throws Exception {
        long generic = inventoryItem("Gaseosa genérica", 10);
        long appleStock = inventoryItem("Gaseosa de manzana", 6);
        long flavour = group("Sabor", true, false);
        long cola = choice(flavour, "Coca-Cola", 0, null);
        long apple = choice(flavour, "Manzana", 0, appleStock);
        long soda = product("Gaseosa personal 350ml", 3000, "DIRECT", List.of(flavour));
        as("admin", put("/api/v1/inventory/product-links/" + soda), Map.of("inventoryItemId", generic, "unitsPerSale", 1))
                .andExpect(status().isOk());

        send("k0", soda, 1).andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("OPTION_REQUIRED"));
        send("k1", soda, 2, apple).andExpect(status().isCreated());

        assertThat(onHand(appleStock)).isEqualTo(4);
        assertThat(onHand(generic)).isEqualTo(10);
        send("k2", soda, 1, cola).andExpect(status().isCreated());
        assertThat(onHand(generic)).isEqualTo(9); // Coca-Cola has no stock of its own: base product stock
        as("laura", get(ACCOUNTS + "/" + account), null)
                .andExpect(jsonPath("$.commands[0].items[0].options[0].groupName").value("Sabor"))
                .andExpect(jsonPath("$.commands[0].items[0].options[0].name").value("Manzana"))
                .andExpect(jsonPath("$.total").value(9000));
    }

    @Test
    @DisplayName("S8 Cancelar un plato con opción repone exactamente el artículo de la opción")
    void cancelRestoresTheOptionItem() throws Exception {
        long appleStock = inventoryItem("Gaseosa de manzana", 6);
        long flavour = group("Sabor", true, false);
        long apple = choice(flavour, "Manzana", 0, appleStock);
        long soda = product("Gaseosa personal 350ml", 3000, "DIRECT", List.of(flavour));
        String body = send("k1", soda, 2, apple).andExpect(status().isCreated()).andReturn().getResponse()
                .getContentAsString();
        long item = json.readTree(body).get("items").get(0).get("id").asLong();
        assertThat(onHand(appleStock)).isEqualTo(4);

        // A direct drink is READY at once, so only the admin may cancel it (the waiter gets REQUIRES_APPROVAL).
        as("admin", post("/api/v1/items/" + item + "/cancel"), null).andExpect(status().isOk());

        assertThat(onHand(appleStock)).isEqualTo(6);
    }

    @Test
    @DisplayName("S8 Opción agotada a mano o por inventario en 0: 409 OPTION_SOLD_OUT y se ve soldOut en el menú; se recupera al reponer")
    void soldOutByHandAndByInventory() throws Exception {
        long grapeStock = inventoryItem("Gaseosa de uva", 1);
        long flavour = group("Sabor", true, false);
        long grape = choice(flavour, "Uva", 0, grapeStock);
        long orange = choice(flavour, "Naranja", 0, null);
        long soda = product("Gaseosa personal 350ml", 3000, "DIRECT", List.of(flavour));

        send("k1", soda, 1, grape).andExpect(status().isCreated());
        assertThat(onHand(grapeStock)).isZero();
        as("laura", get("/api/v1/products"), null)
                .andExpect(jsonPath("$[0].optionGroups[0].choices[?(@.name=='Uva')].soldOut").value(org.hamcrest.Matchers.contains(true)));
        send("k2", soda, 1, grape).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("OPTION_SOLD_OUT"));

        as("admin", patch("/api/v1/option-choices/" + orange + "/available"), Map.of("available", false))
                .andExpect(status().isOk());
        send("k3", soda, 1, orange).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("OPTION_SOLD_OUT"));
        // every choice sold out: the product is not available in the menu
        as("laura", get("/api/v1/menu/availability"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].available").value(false));
    }

    @Test
    @DisplayName("S8 Cerveza: la marca cambia el precio; el recargo queda congelado aunque se edite el menú")
    void beerBrandSurchargeIsFrozen() throws Exception {
        long brand = group("Marca", true, false);
        long aguila = choice(brand, "Águila", 0, null);
        long club = choice(brand, "Club Colombia", 1000, null);
        long beer = product("Cerveza", 5000, "DIRECT", List.of(brand));

        send("k1", beer, 2, club).andExpect(status().isCreated());
        send("k2", beer, 1, aguila).andExpect(status().isCreated());
        Map<String, Object> edit = new LinkedHashMap<>();
        edit.put("name", "Club Colombia");
        edit.put("extraPrice", 2500);
        edit.put("inventoryItemId", null);
        edit.put("unitsPerSale", 1);
        as("admin", put("/api/v1/option-choices/" + club), edit).andExpect(status().isOk());
        as("laura", get(ACCOUNTS + "/" + account), null)
                .andExpect(jsonPath("$.commands", hasSize(2)))
                .andExpect(jsonPath("$.commands[0].items[0].unitPrice").value(6000))
                .andExpect(jsonPath("$.total").value(17000));
    }

    @Test
    @DisplayName("S8 Arepa rellena: el tipo viaja al tablero de cocina sin precios")
    void arepaTypeShowsOnTheKitchenBoard() throws Exception {
        long type = group("Tipo", true, false);
        long ranchera = choice(type, "Ranchera", 1500, null);
        long arepa = product("Arepa rellena", 8000, "DISH", List.of(type));

        send("k1", arepa, 1, ranchera).andExpect(status().isCreated());
        as("jorge", get("/api/v1/kitchen/board"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.tickets[0].items[0].options[0].name").value("Ranchera"))
                .andExpect(jsonPath("$.tickets[0].items[0].options[0].extraPrice").doesNotExist());
        as("laura", get(ACCOUNTS + "/" + account), null)
                .andExpect(jsonPath("$.commands[0].items[0].unitPrice").value(9500))
                .andExpect(jsonPath("$.commands[0].items[0].options[0].extraPrice").value(1500));
    }

    @Test
    @DisplayName("S8 Un grupo obligatorio sin opciones activas no se puede asignar; un grupo se reutiliza en varios productos")
    void assignmentRulesAndReuse() throws Exception {
        long empty = group("Vacío", true, false);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", "Gaseosa 1.5L");
        body.put("categoryId", category);
        body.put("price", 7000);
        body.put("kind", "DIRECT");
        body.put("optionGroupIds", List.of(empty));
        as("admin", post("/api/v1/products"), body).andExpect(status().isUnprocessableContent());

        long flavour = group("Sabor de gaseosa", true, false);
        choice(flavour, "Coca-Cola", 0, null);
        long personal = product("Gaseosa personal", 3000, "DIRECT", List.of(flavour));
        long big = product("Gaseosa 1.5L", 7000, "DIRECT", List.of(flavour));
        as("admin", get(GROUPS), null).andExpect(jsonPath("$[?(@.name=='Sabor de gaseosa')].productCount").value(org.hamcrest.Matchers.contains(2)));
        as("laura", get("/api/v1/products"), null).andExpect(jsonPath("$", hasSize(2)));
        assertThat(personal).isNotEqualTo(big);
    }

    @Test
    @DisplayName("S8 Solo el ADMIN administra grupos; el mesero recibe 403")
    void onlyAdminManagesGroups() throws Exception {
        as("laura", get(GROUPS), null).andExpect(status().isForbidden());
        as("laura", post(GROUPS), Map.of("name", "X", "required", false, "multiple", false)).andExpect(status().isForbidden());
    }
}
