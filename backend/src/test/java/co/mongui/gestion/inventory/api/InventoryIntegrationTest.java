package co.mongui.gestion.inventory.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.function.Supplier;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import jakarta.persistence.EntityManager;
import tools.jackson.databind.JsonNode;

/**
 * Inventario como catálogo maestro: artículos y unidades base, movimientos, historial, vinculación de productos del
 * menú, permisos, idempotencia y concurrencia. El menú y el inventario son independientes: retirar un producto de la
 * carta no afecta al inventario.
 */
class InventoryIntegrationTest extends RoleApiIntegrationTest {

    private static final String INVENTORY = "/api/v1/inventory";
    private static final String ITEMS = INVENTORY + "/items";
    private static final String LINKS = INVENTORY + "/product-links";
    private static final String PRODUCTS = "/api/v1/products";

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Autowired
    private EntityManager entityManager;

    private long categoryId;

    // ---- ayudas

    private long createProduct(String name, String kind) throws Exception {
        if (categoryId == 0) {
            String category = as("admin", post("/api/v1/categories"), Map.of("name", "Bebidas")).andReturn()
                    .getResponse().getContentAsString();
            categoryId = json.readTree(category).get("id").asLong();
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("categoryId", categoryId);
        body.put("price", 5000);
        body.put("kind", kind);
        String created = as("admin", post(PRODUCTS), body).andExpect(status().isCreated()).andReturn().getResponse()
                .getContentAsString();
        return json.readTree(created).get("id").asLong();
    }

    private static Map<String, Object> itemBody(String name, String itemType, String unitType, String unit) {
        Map<String, Object> body = new LinkedHashMap<>();
        if (name != null) {
            body.put("name", name);
        }
        if (itemType != null) {
            body.put("itemType", itemType);
        }
        if (unitType != null) {
            body.put("unitType", unitType);
        }
        if (unit != null) {
            body.put("unit", unit);
        }
        return body;
    }

    private ResultActions createItemAs(String user, String name, String itemType, String unitType, String unit)
            throws Exception {
        return as(user, post(ITEMS), itemBody(name, itemType, unitType, unit));
    }

    private long createItem(String name, String itemType, String unitType, String unit) throws Exception {
        String created = createItemAs("admin", name, itemType, unitType, unit).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(created).get("id").asLong();
    }

    /** Artículo de unidades contables con la etiqueta dada. */
    private long item(String name, String unit) throws Exception {
        return createItem(name, "OTHER", "UNIT", unit);
    }

    private ResultActions patchItem(long id, String name, String itemType, String unitType, String unit)
            throws Exception {
        return as("admin", patch(ITEMS + "/" + id), itemBody(name, itemType, unitType, unit));
    }

    private ResultActions setActive(long id, boolean active) throws Exception {
        return as("admin", patch(ITEMS + "/" + id + "/active"), Map.of("active", active));
    }

    private ResultActions move(String user, long itemId, String type, Object quantity, String reason)
            throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", type);
        body.put("reasonCode", "OTHER");
        if ("ADJUSTMENT".equals(type)) {
            // Conteo físico: el cliente envía la existencia que veía y lo que contó.
            body.put("expectedBefore", currentOnHand(itemId));
            body.put("counted", quantity);
        } else {
            body.put("quantity", quantity);
        }
        if (reason != null) {
            body.put("reason", reason);
        }
        return as(user, post(ITEMS + "/" + itemId + "/movements"), body);
    }

    /** Existencia actual leída directo de la base (0 si el artículo no existe), lo que "veía" el cliente. */
    private long currentOnHand(long itemId) {
        List<Long> rows = jdbcTemplate.queryForList("SELECT quantity_on_hand FROM inventory_item WHERE id = ?",
                Long.class, itemId);
        return rows.isEmpty() ? 0 : rows.get(0);
    }

    private ResultActions move(long itemId, String type, Object quantity, String reason) throws Exception {
        return move("admin", itemId, type, quantity, reason);
    }

    private ResultActions link(String user, long productId, long itemId, Object unitsPerSale) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("inventoryItemId", itemId);
        body.put("unitsPerSale", unitsPerSale);
        return as(user, put(LINKS + "/" + productId), body);
    }

    private ResultActions link(long productId, long itemId, Object unitsPerSale) throws Exception {
        return link("admin", productId, itemId, unitsPerSale);
    }

    private JsonNode row(long itemId) throws Exception {
        String body = as("admin", get(ITEMS), null).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString();
        for (JsonNode node : json.readTree(body)) {
            if (node.get("id").asLong() == itemId) {
                return node;
            }
        }
        throw new AssertionError("El artículo " + itemId + " no aparece en el inventario");
    }

    private long onHand(long itemId) throws Exception {
        return row(itemId).get("quantityOnHand").asLong();
    }

    private long movementCount(long itemId) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_movement WHERE inventory_item_id = ?",
                Long.class, itemId);
    }

    /** El libro cuadra: la existencia es la suma de los cambios (todo parte de 0 y solo cambia por movimientos). */
    private void assertLedgerBalances(long itemId) {
        Long onHand = jdbcTemplate.queryForObject("SELECT quantity_on_hand FROM inventory_item WHERE id = ?",
                Long.class, itemId);
        Long sum = jdbcTemplate.queryForObject(
                "SELECT coalesce(sum(quantity_change), 0) FROM inventory_movement WHERE inventory_item_id = ?",
                Long.class, itemId);
        assertThat(onHand).as("existencia = suma de movimientos").isEqualTo(sum);
    }

    // ---- artículos y unidades base

    @Test
    @DisplayName("S12 el inventario crea artículos de cualquier clase sin precio ni categoría; gramos y mililitros llevan etiqueta fija")
    void createAndListItems() throws Exception {
        long agua = createItem("Agua", "BEVERAGE", "UNIT", "botella");
        createItemAs("admin", "Harina", "INGREDIENT", "GRAM", "kilos").andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Harina")).andExpect(jsonPath("$.itemType").value("INGREDIENT"))
                .andExpect(jsonPath("$.unitType").value("GRAM")).andExpect(jsonPath("$.unit").value("g"))
                .andExpect(jsonPath("$.active").value(true)).andExpect(jsonPath("$.quantityOnHand").value(0))
                .andExpect(jsonPath("$.linkedProductCount").value(0));
        createItemAs("admin", "Leche", "INGREDIENT", "MILLILITER", null).andExpect(status().isCreated())
                .andExpect(jsonPath("$.unit").value("ml"));
        createItemAs("admin", "Servilletas", "SUPPLY", "UNIT", " paquete ").andExpect(status().isCreated())
                .andExpect(jsonPath("$.unit").value("paquete"));

        as("admin", get(ITEMS), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(4)))
                .andExpect(jsonPath("$[0].name").value("Agua")).andExpect(jsonPath("$[1].name").value("Harina"))
                .andExpect(jsonPath("$[2].name").value("Leche")).andExpect(jsonPath("$[3].name").value("Servilletas"));
        as("admin", get(ITEMS).param("type", "INGREDIENT"), null).andExpect(jsonPath("$", hasSize(2)));
        as("admin", get(ITEMS).param("type", "BEVERAGE"), null).andExpect(jsonPath("$", hasSize(1)));
        as("admin", get(ITEMS).param("active", "false"), null).andExpect(jsonPath("$", hasSize(0)));
        as("admin", get(ITEMS).param("type", "NOPE"), null).andExpect(status().isBadRequest());

        assertThat(onHand(agua)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM product", Long.class))
                .as("un artículo no crea productos del menú").isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT product_id FROM inventory_item WHERE id = ?", Long.class, agua))
                .as("product_id de V6 queda sin uso").isNull();
    }

    @Test
    @DisplayName("S12 nombre, tipo, unidad base y etiqueta se validan; el nombre es único sin distinguir mayúsculas")
    void itemValidation() throws Exception {
        createItemAs("admin", "   ", "OTHER", "UNIT", "u").andExpect(status().isUnprocessableContent());
        createItemAs("admin", "x".repeat(61), "OTHER", "UNIT", "u").andExpect(status().isBadRequest());
        createItemAs("admin", null, "OTHER", "UNIT", "u").andExpect(status().isBadRequest());
        createItemAs("admin", "A", null, "UNIT", "u").andExpect(status().isBadRequest());
        createItemAs("admin", "A", "OTHER", null, "u").andExpect(status().isBadRequest());
        createItemAs("admin", "A", "FOO", "UNIT", "u").andExpect(status().isBadRequest());
        createItemAs("admin", "A", "OTHER", "KILO", "u").andExpect(status().isBadRequest());
        createItemAs("admin", "A", "OTHER", "UNIT", "  ").andExpect(status().isUnprocessableContent());
        createItemAs("admin", "A", "OTHER", "UNIT", null).andExpect(status().isUnprocessableContent());
        createItemAs("admin", "A", "OTHER", "UNIT", "u".repeat(21)).andExpect(status().isBadRequest());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_item", Long.class)).isZero();

        item("Agua", "botella");
        for (String repeated : List.of("agua", "AGUA", " Agua ")) {
            createItemAs("admin", repeated, "OTHER", "UNIT", "u").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("DUPLICATE"));
        }
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_item", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S12 editar un artículo cambia nombre, tipo y etiqueta; el nombre sigue siendo único y existir es obligatorio")
    void updateItem() throws Exception {
        long sal = createItem("Sal", "SUPPLY", "UNIT", "bolsa");
        item("Pimienta", "frasco");

        patchItem(sal, "Sal fina", "INGREDIENT", "UNIT", "paquete").andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Sal fina")).andExpect(jsonPath("$.itemType").value("INGREDIENT"))
                .andExpect(jsonPath("$.unit").value("paquete"));
        patchItem(sal, "pimienta", "INGREDIENT", "UNIT", "paquete").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE"));
        patchItem(sal, "SAL FINA", "INGREDIENT", "UNIT", "paquete").andExpect(status().isOk());
        patchItem(sal, "  ", "INGREDIENT", "UNIT", "paquete").andExpect(status().isUnprocessableContent());
        patchItem(999_999, "Nada", "OTHER", "UNIT", "u").andExpect(status().isNotFound());
        assertThat(row(sal).get("name").asString()).isEqualTo("SAL FINA");
    }

    @Test
    @DisplayName("S13 la unidad base solo cambia mientras el artículo no tiene movimientos (409 UNIT_TYPE_LOCKED)")
    void unitTypeLockedAfterMovements() throws Exception {
        long id = item("Azúcar", "bolsa");

        patchItem(id, "Azúcar", "INGREDIENT", "GRAM", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.unitType").value("GRAM")).andExpect(jsonPath("$.unit").value("g"));
        move(id, "ENTRY", 5000, "Compra").andExpect(status().isCreated());

        patchItem(id, "Azúcar", "INGREDIENT", "MILLILITER", null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("UNIT_TYPE_LOCKED"));
        patchItem(id, "Azúcar", "INGREDIENT", "UNIT", "bolsa").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("UNIT_TYPE_LOCKED"));
        assertThat(row(id).get("unitType").asString()).isEqualTo("GRAM");
        assertThat(onHand(id)).isEqualTo(5000);

        patchItem(id, "Azúcar blanca", "INGREDIENT", "GRAM", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Azúcar blanca")).andExpect(jsonPath("$.quantityOnHand").value(5000));
    }

    @Test
    @DisplayName("S14 desactivar un artículo conserva existencia e historial; reactivarlo recupera los movimientos")
    void deactivatingKeepsStockAndHistory() throws Exception {
        long id = item("Cerveza", "botella");
        move(id, "ENTRY", 10, "Compra").andExpect(status().isCreated());

        setActive(id, false).andExpect(status().isOk()).andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.quantityOnHand").value(10));
        as("admin", get(ITEMS).param("active", "false"), null).andExpect(jsonPath("$", hasSize(1)));
        as("admin", get(ITEMS).param("active", "true"), null).andExpect(jsonPath("$", hasSize(0)));
        as("admin", get(INVENTORY + "/movements").param("itemId", String.valueOf(id)), null)
                .andExpect(jsonPath("$.totalElements").value(1));

        setActive(id, true).andExpect(status().isOk()).andExpect(jsonPath("$.active").value(true));
        move(id, "ENTRY", 2, null).andExpect(status().isCreated());
        assertThat(onHand(id)).isEqualTo(12);
        setActive(999_999, false).andExpect(status().isNotFound());
        as("admin", patch(ITEMS + "/" + id + "/active"), Map.of()).andExpect(status().isBadRequest());
    }

    // ---- movimientos

    @Test
    @DisplayName("S2 una entrada suma, se registra con signo, existencia resultante, motivo, usuario y fecha")
    void entry() throws Exception {
        long id = item("Agua", "botella");
        move(id, "ENTRY", 24, "  Compra proveedor ").andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("ENTRY"))
                .andExpect(jsonPath("$.quantityChange").value(24))
                .andExpect(jsonPath("$.quantityAfter").value(24))
                .andExpect(jsonPath("$.reason").value("Compra proveedor"))
                .andExpect(jsonPath("$.userName").value("Administrador"))
                .andExpect(jsonPath("$.itemId").value(id))
                .andExpect(jsonPath("$.itemName").value("Agua"))
                .andExpect(jsonPath("$.createdAt").isNotEmpty());
        move(id, "ENTRY", 6, null).andExpect(status().isCreated()).andExpect(jsonPath("$.reason").doesNotExist());
        assertThat(onHand(id)).isEqualTo(30);
        assertLedgerBalances(id);
    }

    @Test
    @DisplayName("S2 una salida resta; pedir más de lo que hay da 409 INSUFFICIENT_STOCK sin cambiar nada")
    void exit() throws Exception {
        long id = item("Pan", "unidad");
        move(id, "ENTRY", 10, "Compra").andExpect(status().isCreated());
        move(id, "EXIT", 4, "Merma").andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantityChange").value(-4)).andExpect(jsonPath("$.quantityAfter").value(6));

        move(id, "EXIT", 7, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_STOCK"))
                .andExpect(jsonPath("$.detail").value("Existencia insuficiente. Hay 6 y se piden 7."));
        assertThat(onHand(id)).isEqualTo(6);
        assertThat(movementCount(id)).isEqualTo(2);

        move(id, "EXIT", 6, null).andExpect(status().isCreated()).andExpect(jsonPath("$.quantityAfter").value(0));
        move(id, "EXIT", 1, null).andExpect(status().isConflict());
        assertThat(onHand(id)).isZero();
        assertLedgerBalances(id);
    }

    @Test
    @DisplayName("S2 un ajuste recibe el conteo físico y registra la diferencia, con motivo obligatorio")
    void adjustment() throws Exception {
        long id = createItem("Arroz", "INGREDIENT", "GRAM", null);
        move(id, "ENTRY", 6, null).andExpect(status().isCreated());

        move(id, "ADJUSTMENT", 25, "Conteo del lunes").andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("ADJUSTMENT"))
                .andExpect(jsonPath("$.quantityChange").value(19))
                .andExpect(jsonPath("$.quantityAfter").value(25))
                .andExpect(jsonPath("$.reason").value("Conteo del lunes"));
        move(id, "ADJUSTMENT", 2, "Se dañó un bulto").andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantityChange").value(-23)).andExpect(jsonPath("$.quantityAfter").value(2));
        move(id, "ADJUSTMENT", 0, "Se acabó").andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantityChange").value(-2)).andExpect(jsonPath("$.quantityAfter").value(0));

        move(id, "ADJUSTMENT", 0, "Otra vez").andExpect(status().isUnprocessableContent());
        move(id, "ADJUSTMENT", 5, null).andExpect(status().isUnprocessableContent());
        move(id, "ADJUSTMENT", 5, "   ").andExpect(status().isUnprocessableContent());
        assertThat(onHand(id)).isZero();
        assertThat(movementCount(id)).isEqualTo(4);
        assertLedgerBalances(id);
    }

    @Test
    @DisplayName("S1 cantidades y motivos inválidos se rechazan sin tocar la existencia")
    void invalidQuantities() throws Exception {
        long id = item("Leche", "litro");
        move(id, "ENTRY", 10, null).andExpect(status().isCreated());

        for (String type : List.of("ENTRY", "EXIT")) {
            move(id, type, 0, null).andExpect(status().isUnprocessableContent());
            move(id, type, -3, null).andExpect(status().isUnprocessableContent());
            move(id, type, 1_000_001, null).andExpect(status().isUnprocessableContent());
            move(id, type, null, null).andExpect(status().isBadRequest());
            // A fraction on a unit-counted item ("litro" label, no fractions) is a business rule, not a malformed body.
            move(id, type, 2.5, null).andExpect(status().isUnprocessableContent());
            move(id, type, "mucho", null).andExpect(status().isBadRequest());
        }
        move(id, "ADJUSTMENT", -1, "Mal conteo").andExpect(status().isUnprocessableContent());
        move(id, "ADJUSTMENT", 1_000_000_001L, "Mal conteo").andExpect(status().isUnprocessableContent());
        move(id, "ENTRY", 5, "x".repeat(121)).andExpect(status().isBadRequest());
        assertThat(onHand(id)).isEqualTo(10);
        assertThat(movementCount(id)).isEqualTo(1);
    }

    @Test
    @DisplayName("S13 la existencia no supera el tope; 1 000 000 g (una tonelada) caben en un movimiento")
    void maximumOnHand() throws Exception {
        long id = createItem("Sal gruesa", "INGREDIENT", "GRAM", null);
        move(id, "ENTRY", 1_000_000, "Una tonelada").andExpect(status().isCreated());
        move(id, "ADJUSTMENT", 1_000_000_000L, "Tope").andExpect(status().isCreated());
        move(id, "ENTRY", 1, null).andExpect(status().isUnprocessableContent());
        assertThat(onHand(id)).isEqualTo(1_000_000_000L);
    }

    @Test
    @DisplayName("S9 solo existen los tipos ENTRY, EXIT y ADJUSTMENT: SALE y SALE_REVERSAL se rechazan")
    void onlyManualTypes() throws Exception {
        long id = item("Hielo", "bolsa");
        // Los tipos automáticos existen pero no se crean a mano: 422 con su mensaje.
        for (String type : List.of("SALE", "SALE_REVERSAL")) {
            move(id, type, 1, "x").andExpect(status().isUnprocessableEntity());
        }
        // Un tipo inexistente (o vacío) ni siquiera es un MovementType: 400.
        for (String type : List.of("entry", "")) {
            move(id, type, 1, "x").andExpect(status().isBadRequest());
        }
        as("admin", post(ITEMS + "/" + id + "/movements"), Map.of("quantity", 1, "reasonCode", "OTHER")).andExpect(status().isBadRequest());
        assertThat(movementCount(id)).isZero();
    }

    @Test
    @DisplayName("S2 un artículo inexistente no admite movimientos")
    void missingItem() throws Exception {
        for (String type : List.of("ENTRY", "EXIT", "ADJUSTMENT")) {
            move(999_999, type, 1, "x").andExpect(status().isNotFound());
        }
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_movement", Long.class)).isZero();
    }

    @Test
    @DisplayName("S14 un artículo inactivo bloquea ENTRY y EXIT (ITEM_INACTIVE) pero permite ADJUSTMENT")
    void inactiveItemMovements() throws Exception {
        long id = item("Descontinuado", "unidad");
        move(id, "ENTRY", 10, null).andExpect(status().isCreated());
        setActive(id, false).andExpect(status().isOk());

        move(id, "ENTRY", 1, null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ITEM_INACTIVE"));
        move(id, "EXIT", 1, null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ITEM_INACTIVE"));
        assertThat(onHand(id)).isEqualTo(10);

        move(id, "ADJUSTMENT", 7, "Conteo final").andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantityChange").value(-3));
        assertThat(onHand(id)).isEqualTo(7);
        assertThat(row(id).get("active").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("S14 publicar, retirar o volver a publicar un producto del menú no afecta al inventario")
    void menuPublicationDoesNotAffectInventory() throws Exception {
        long item = item("Gaseosa", "botella");
        move(item, "ENTRY", 10, "Compra").andExpect(status().isCreated());
        long product = createProduct("Gaseosa 350", "DIRECT");
        link(product, item, 1).andExpect(status().isOk());

        as("admin", patch(PRODUCTS + "/" + product + "/active"), Map.of("active", false)).andExpect(status().isOk());
        move(item, "ENTRY", 5, "Entra mercancía con el producto retirado").andExpect(status().isCreated());
        move(item, "EXIT", 3, "Sale mercancía con el producto retirado").andExpect(status().isCreated());
        assertThat(onHand(item)).isEqualTo(12);
        assertThat(row(item).get("active").asBoolean()).isTrue();
        assertThat(row(item).get("linkedProductCount").asLong()).isEqualTo(1);

        as("admin", patch(PRODUCTS + "/" + product + "/active"), Map.of("active", true)).andExpect(status().isOk());
        assertThat(onHand(item)).isEqualTo(12);
        assertThat(movementCount(item)).isEqualTo(3);
        assertLedgerBalances(item);
    }

    // ---- historial

    @Test
    @DisplayName("S10 el historial va del más reciente al más antiguo, filtra por artículo y pagina")
    void history() throws Exception {
        long a = item("Artículo A", "unidad");
        long b = item("Artículo B", "unidad");
        move(a, "ENTRY", 10, "Compra A").andExpect(status().isCreated());
        move(b, "ENTRY", 5, "Compra B").andExpect(status().isCreated());
        move(a, "EXIT", 3, "Merma A").andExpect(status().isCreated());

        as("admin", get(INVENTORY + "/movements"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.content[0].reason").value("Merma A"))
                .andExpect(jsonPath("$.content[1].reason").value("Compra B"))
                .andExpect(jsonPath("$.content[2].reason").value("Compra A"))
                .andExpect(jsonPath("$.content[0].userName").value("Administrador"));
        as("admin", get(INVENTORY + "/movements").param("itemId", String.valueOf(a)), null)
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].itemName").value("Artículo A"))
                .andExpect(jsonPath("$.content[0].quantityChange").value(-3))
                .andExpect(jsonPath("$.content[0].quantityAfter").value(7));
        as("admin", get(INVENTORY + "/movements").param("size", "2").param("page", "1"), null)
                .andExpect(jsonPath("$.content", hasSize(1))).andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.content[0].reason").value("Compra A"));
        as("admin", get(INVENTORY + "/movements").param("size", "500"), null)
                .andExpect(jsonPath("$.size").value(100));
    }

    @Test
    @DisplayName("S10 el historial filtra por fechas del día de negocio, ambas inclusivas, y valida el rango")
    void historyDateFilter() throws Exception {
        long id = item("Artículo C", "unidad");
        move(id, "ENTRY", 1, "Hoy").andExpect(status().isCreated());
        LocalDate today = LocalDate.now(ZoneId.of("America/Bogota"));

        as("admin", get(INVENTORY + "/movements").param("from", today.toString()).param("to", today.toString()), null)
                .andExpect(jsonPath("$.totalElements").value(1));
        as("admin", get(INVENTORY + "/movements").param("to", today.minusDays(1).toString()), null)
                .andExpect(jsonPath("$.totalElements").value(0));
        as("admin", get(INVENTORY + "/movements").param("from", today.plusDays(1).toString()), null)
                .andExpect(jsonPath("$.totalElements").value(0));
        as("admin", get(INVENTORY + "/movements").param("from", today.toString()).param("to", today.minusDays(1).toString()),
                null).andExpect(status().isUnprocessableContent());
        as("admin", get(INVENTORY + "/movements").param("from", "ayer"), null).andExpect(status().isBadRequest());
        as("admin", get(INVENTORY + "/movements").param("size", "0"), null).andExpect(status().isUnprocessableContent());
    }

    @Test
    @DisplayName("S10 el historial es inmutable en la base y las restricciones de existencia, unidad y vinculación se cumplen")
    void databaseGuarantees() throws Exception {
        long id = item("Artículo D", "unidad");
        move(id, "ENTRY", 5, "Compra").andExpect(status().isCreated());
        long product = createProduct("Producto D", "DIRECT");

        assertThatThrownBy(() -> jdbcTemplate.update("UPDATE inventory_movement SET quantity_change = 99"))
                .isInstanceOf(DataAccessException.class).hasMessageContaining("inmutable");
        assertThatThrownBy(() -> jdbcTemplate.update("DELETE FROM inventory_movement"))
                .isInstanceOf(DataAccessException.class).hasMessageContaining("inmutable");
        assertThatThrownBy(() -> jdbcTemplate.update("UPDATE inventory_item SET quantity_on_hand = -1"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("UPDATE inventory_item SET unit_type = 'GRAM', unit = 'kg'"))
                .as("la etiqueta de gramos es fija").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("UPDATE inventory_item SET item_type = 'FOO'"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("UPDATE product SET units_per_sale = 0 WHERE id = ?", product))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("UPDATE product SET inventory_item_id = 999999 WHERE id = ?", product))
                .as("el artículo vinculado debe existir").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("DELETE FROM inventory_item WHERE id = ?", id))
                .as("un artículo con historial no se borra").isInstanceOf(DataIntegrityViolationException.class);
        assertThat(onHand(id)).isEqualTo(5);
        assertThat(movementCount(id)).isEqualTo(1);
    }

    // ---- vinculación de productos del menú

    @Test
    @DisplayName("S17 un producto se vincula a un artículo con unidades por venta, se cambia y se desvincula sin perder artículo ni historial")
    void linkAndUnlink() throws Exception {
        long item = item("Cerveza", "botella");
        move(item, "ENTRY", 24, "Compra").andExpect(status().isCreated());
        long direct = createProduct("Cerveza botella", "DIRECT");

        link(direct, item, 1).andExpect(status().isOk()).andExpect(jsonPath("$.productId").value(direct))
                .andExpect(jsonPath("$.productName").value("Cerveza botella"))
                .andExpect(jsonPath("$.inventoryItemId").value(item))
                .andExpect(jsonPath("$.inventoryItemName").value("Cerveza")).andExpect(jsonPath("$.unitsPerSale").value(1));
        link(direct, item, 6).andExpect(status().isOk()).andExpect(jsonPath("$.unitsPerSale").value(6));
        as("admin", get(LINKS), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].unitsPerSale").value(6));
        assertThat(row(item).get("linkedProductCount").asLong()).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("SELECT track_stock FROM product WHERE id = ?", Boolean.class, direct))
                .as("track_stock de V6 ya no se escribe").isFalse();

        as("admin", delete(LINKS + "/" + direct), null).andExpect(status().isNoContent());
        as("admin", delete(LINKS + "/" + direct), null).andExpect(status().isNoContent());
        as("admin", get(LINKS), null).andExpect(jsonPath("$", hasSize(0)));
        Map<String, Object> product = jdbcTemplate.queryForMap(
                "SELECT inventory_item_id, units_per_sale FROM product WHERE id = ?", direct);
        assertThat(product.get("inventory_item_id")).isNull();
        assertThat(((Number) product.get("units_per_sale")).intValue()).isEqualTo(1);
        assertThat(onHand(item)).as("desvincular conserva existencia").isEqualTo(24);
        assertThat(movementCount(item)).as("y historial").isEqualTo(1);
        assertThat(row(item).get("linkedProductCount").asLong()).isZero();
    }

    @Test
    @DisplayName("S17 varios productos, DIRECT y DISH, pueden usar el mismo artículo con distintas unidades por venta")
    void manyProductsOneItem() throws Exception {
        long item = item("Cerveza", "botella");
        long bottle = createProduct("Cerveza botella", "DIRECT");
        long bucket = createProduct("Balde de cerveza", "DIRECT");
        long dish = createProduct("Michelada", "DISH");

        link(bottle, item, 1).andExpect(status().isOk());
        link(bucket, item, 6).andExpect(status().isOk());
        link(dish, item, 1).andExpect(status().isOk());

        as("admin", get(LINKS), null).andExpect(jsonPath("$", hasSize(3)));
        assertThat(row(item).get("linkedProductCount").asLong()).isEqualTo(3);
        as("admin", delete(LINKS + "/" + bucket), null).andExpect(status().isNoContent());
        assertThat(row(item).get("linkedProductCount").asLong()).isEqualTo(2);
    }

    @Test
    @DisplayName("S17 la vinculación valida unidades por venta, producto y artículo; un artículo inactivo no se vincula")
    void linkRules() throws Exception {
        long item = item("Refresco", "botella");
        long other = item("Jugo", "botella");
        long product = createProduct("Refresco 400", "DIRECT");
        long second = createProduct("Refresco 1L", "DIRECT");

        link(product, item, 0).andExpect(status().isUnprocessableContent());
        link(product, item, 1_000_001).andExpect(status().isUnprocessableContent());
        link(product, item, null).andExpect(status().isBadRequest());
        link(product, item, 1.5).andExpect(status().isBadRequest());
        link(product, 999_999, 1).andExpect(status().isNotFound());
        link(999_999, item, 1).andExpect(status().isNotFound());
        as("admin", put(LINKS + "/" + product), Map.of("unitsPerSale", 1)).andExpect(status().isBadRequest());
        as("admin", delete(LINKS + "/999999"), null).andExpect(status().isNotFound());
        as("admin", get(LINKS), null).andExpect(jsonPath("$", hasSize(0)));

        link(product, item, 2).andExpect(status().isOk());
        setActive(item, false).andExpect(status().isOk());
        link(second, item, 1).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ITEM_INACTIVE"));
        link(product, item, 3).andExpect(status().isOk()).andExpect(jsonPath("$.unitsPerSale").value(3));
        setActive(other, false).andExpect(status().isOk());
        link(product, other, 1).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ITEM_INACTIVE"));

        Map<String, Object> state = jdbcTemplate.queryForMap(
                "SELECT inventory_item_id, units_per_sale FROM product WHERE id = ?", product);
        assertThat(((Number) state.get("inventory_item_id")).longValue()).isEqualTo(item);
        assertThat(((Number) state.get("units_per_sale")).intValue()).isEqualTo(3);
        assertThat(jdbcTemplate.queryForObject("SELECT inventory_item_id FROM product WHERE id = ?", Long.class, second))
                .isNull();
    }

    // ---- permisos y DTOs

    @Test
    @DisplayName("S10 solo el administrador consulta o modifica el inventario: cajero, mesero y cocina reciben 403 en todo y nada cambia")
    void permissions() throws Exception {
        long id = item("Artículo E", "unidad");
        move(id, "ENTRY", 10, "Compra").andExpect(status().isCreated());
        long product = createProduct("Producto E", "DIRECT");

        for (String user : List.of("camila", "laura", "jorge")) {
            as(user, get(ITEMS), null).andExpect(status().isForbidden());
            createItemAs(user, "Intruso", "OTHER", "UNIT", "u").andExpect(status().isForbidden());
            as(user, patch(ITEMS + "/" + id), itemBody("Renombrado", "OTHER", "UNIT", "u")).andExpect(status().isForbidden());
            as(user, patch(ITEMS + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isForbidden());
            as(user, get(INVENTORY + "/movements"), null).andExpect(status().isForbidden());
            move(user, id, "ENTRY", 5, "Intento").andExpect(status().isForbidden());
            move(user, id, "EXIT", 5, "Intento").andExpect(status().isForbidden());
            move(user, id, "ADJUSTMENT", 99, "Intento").andExpect(status().isForbidden());
            as(user, get(LINKS), null).andExpect(status().isForbidden());
            link(user, product, id, 1).andExpect(status().isForbidden());
            as(user, delete(LINKS + "/" + product), null).andExpect(status().isForbidden());
        }
        mockMvc.perform(get(ITEMS)).andExpect(status().isUnauthorized());
        mockMvc.perform(get(LINKS)).andExpect(status().isUnauthorized());
        mockMvc.perform(post(ITEMS + "/" + id + "/movements").contentType("application/json")
                .content("{\"type\":\"ENTRY\",\"quantity\":1,\"reasonCode\":\"OTHER\"}")).andExpect(status().isUnauthorized());

        assertThat(onHand(id)).isEqualTo(10);
        assertThat(movementCount(id)).isEqualTo(1);
        assertThat(row(id).get("name").asString()).isEqualTo("Artículo E");
        assertThat(row(id).get("active").asBoolean()).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_item", Long.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("SELECT inventory_item_id FROM product WHERE id = ?", Long.class, product))
                .isNull();
    }

    @Test
    @DisplayName("S10 los productos que ven los cuatro perfiles no exponen existencias, unidad ni vinculación; cocina sigue sin precio")
    void productDtosDoNotExposeStock() throws Exception {
        long id = item("Artículo F", "unidad");
        move(id, "ENTRY", 10, "Compra").andExpect(status().isCreated());
        long product = createProduct("Producto F", "DIRECT");
        link(product, id, 2).andExpect(status().isOk());

        for (String user : List.of("admin", "camila", "laura", "jorge")) {
            as(user, get(PRODUCTS), null).andExpect(status().isOk())
                    .andExpect(jsonPath("$[0].quantityOnHand").doesNotExist())
                    .andExpect(jsonPath("$[0].unit").doesNotExist())
                    .andExpect(jsonPath("$[0].inventoryItemId").doesNotExist())
                    .andExpect(jsonPath("$[0].unitsPerSale").doesNotExist())
                    .andExpect(jsonPath("$[0].linkedProductCount").doesNotExist())
                    .andExpect(jsonPath("$[0].trackStock").doesNotExist())
                    .andExpect(jsonPath("$[0].tracked").doesNotExist());
        }
        as("jorge", get(PRODUCTS), null).andExpect(jsonPath("$[0].price").doesNotExist());
        as("laura", get(PRODUCTS), null).andExpect(jsonPath("$[0].price").value(5000));
    }

    // ---- idempotencia

    @Test
    @DisplayName("S4 con la misma Idempotency-Key un reintento no registra otro movimiento y devuelve la respuesta guardada")
    void idempotentRetry() throws Exception {
        long id = item("Artículo G", "unidad");
        Map<String, Object> body = Map.of("type", "ENTRY", "quantity", 8, "reasonCode", "PURCHASE", "reason", "Compra");
        String token = login("admin");

        String first = withToken(token, post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "k-1"), body)
                .andExpect(status().isCreated()).andExpect(header().doesNotExist("Idempotency-Replayed")).andReturn()
                .getResponse().getContentAsString();
        String second = withToken(token, post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "k-1"),
                body).andExpect(status().isCreated()).andExpect(header().string("Idempotency-Replayed", "true"))
                .andReturn().getResponse().getContentAsString();

        assertThat(json.readTree(second)).isEqualTo(json.readTree(first));
        assertThat(onHand(id)).isEqualTo(8);
        assertThat(movementCount(id)).isEqualTo(1);

        withToken(token, post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "k-1"),
                Map.of("type", "ENTRY", "quantity", 9, "reasonCode", "PURCHASE", "reason", "Compra")).andExpect(status().isUnprocessableContent());
        withToken(token, post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "k-2"), body)
                .andExpect(status().isCreated());
        assertThat(onHand(id)).isEqualTo(16);
    }

    @Test
    @DisplayName("S4 sin clave cada envío es un movimiento; una operación rechazada no consume la clave")
    void withoutKeyAndFailedAttempt() throws Exception {
        long id = item("Artículo H", "unidad");
        move(id, "ENTRY", 1, null).andExpect(status().isCreated());
        move(id, "ENTRY", 1, null).andExpect(status().isCreated());
        assertThat(onHand(id)).isEqualTo(2);

        String token = login("admin");
        Map<String, Object> tooMuch = Map.of("type", "EXIT", "quantity", 50, "reasonCode", "OTHER");
        withToken(token, post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "k-fail"), tooMuch)
                .andExpect(status().isConflict());
        move(id, "ENTRY", 100, null).andExpect(status().isCreated());
        withToken(token, post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "k-fail"), tooMuch)
                .andExpect(status().isCreated());
        assertThat(onHand(id)).isEqualTo(52);
        assertLedgerBalances(id);
    }

    @Test
    @DisplayName("S4 una clave de idempotencia con forma inválida da 400")
    void invalidKey() throws Exception {
        long id = item("Artículo I", "unidad");
        withToken(login("admin"), post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "x".repeat(81)),
                Map.of("type", "ENTRY", "quantity", 1, "reasonCode", "OTHER")).andExpect(status().isBadRequest());
        assertThat(movementCount(id)).isZero();
    }

    // ---- concurrencia

    /** Respuesta de una petición concurrente. {@code code} es la propiedad {@code code} del ProblemDetail, o vacío. */
    private record Outcome(String type, int status, String code) {
    }

    private <T> List<T> runConcurrently(int threads, Supplier<T> call) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<T>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < threads; i++) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return call.get();
                }));
            }
            start.countDown();
            List<T> results = new ArrayList<>();
            for (Future<T> future : futures) {
                results.add(future.get());
            }
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    private Outcome outcomeOf(String type, ResultActions result) throws Exception {
        var response = result.andReturn().getResponse();
        String body = response.getContentAsString();
        String code = body.isBlank() ? "" : json.readTree(body).path("code").asString("");
        return new Outcome(type, response.getStatus(), code);
    }

    private Outcome postOutcome(String token, long itemId, Map<String, Object> body) {
        try {
            return outcomeOf(String.valueOf(body.get("type")),
                    withToken(token, post(ITEMS + "/" + itemId + "/movements"), body));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private Outcome editOutcome(String token, long itemId, String name, String unit) {
        try {
            return outcomeOf("EDIT", withToken(token, patch(ITEMS + "/" + itemId), itemBody(name, "OTHER", "UNIT", unit)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private Outcome linkOutcome(String token, long productId, long itemId, int units) {
        try {
            return outcomeOf("LINK", withToken(token, put(LINKS + "/" + productId),
                    Map.of("inventoryItemId", itemId, "unitsPerSale", units)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Un 409 solo es válido si es una regla de negocio (existencia insuficiente). Un 409 por @Version (sin código) o
     * cualquier otro código significa que el bloqueo no serializó las operaciones: el @Version no puede hacer pasar
     * estas pruebas por sí solo.
     */
    private void assertOnlyBusinessConflicts(List<Outcome> outcomes) {
        assertThat(outcomes.stream().filter(o -> o.status() == 409))
                .as("todo 409 debe ser INSUFFICIENT_STOCK o COUNT_STALE; un 409 sin código es un conflicto de @Version")
                .allSatisfy(o -> assertThat(o.code()).isIn("INSUFFICIENT_STOCK", "COUNT_STALE"));
    }

    @Test
    @DisplayName("S8 30 salidas simultáneas de 1 sobre una existencia de 10: exactamente 10 éxitos, 20 INSUFFICIENT_STOCK y queda en 0")
    void concurrentExitsNeverOversell() throws Exception {
        long id = item("Concurrente 1", "unidad");
        move(id, "ENTRY", 10, "Inicial").andExpect(status().isCreated());
        String token = login("admin");

        List<Outcome> outcomes = runConcurrently(30, () -> postOutcome(token, id, Map.of("type", "EXIT", "quantity", 1, "reasonCode", "OTHER")));

        assertThat(outcomes.stream().filter(o -> o.status() == 201).count()).as("salidas aceptadas").isEqualTo(10);
        assertThat(outcomes.stream().filter(o -> o.status() == 409 && "INSUFFICIENT_STOCK".equals(o.code())).count())
                .as("rechazadas por falta de existencia").isEqualTo(20);
        assertOnlyBusinessConflicts(outcomes);
        assertThat(onHand(id)).isZero();
        assertThat(movementCount(id)).isEqualTo(11);
        // Cada salida vio la existencia ya actualizada por la anterior: las existencias resultantes son 9, 8, ... 0.
        List<Long> afters = jdbcTemplate.queryForList(
                "SELECT quantity_after FROM inventory_movement WHERE type = 'EXIT' ORDER BY quantity_after", Long.class);
        assertThat(afters).containsExactly(0L, 1L, 2L, 3L, 4L, 5L, 6L, 7L, 8L, 9L);
        assertLedgerBalances(id);
    }

    @Test
    @DisplayName("S8 tres salidas simultáneas de 8 sobre 10: solo una pasa y las otras dos reciben INSUFFICIENT_STOCK")
    void concurrentLargeExits() throws Exception {
        long id = item("Concurrente 2", "unidad");
        move(id, "ENTRY", 10, "Inicial").andExpect(status().isCreated());
        String token = login("admin");

        List<Outcome> outcomes = runConcurrently(3, () -> postOutcome(token, id, Map.of("type", "EXIT", "quantity", 8, "reasonCode", "OTHER")));

        assertThat(outcomes.stream().filter(o -> o.status() == 201).count()).isEqualTo(1);
        assertThat(outcomes.stream().filter(o -> o.status() == 409 && "INSUFFICIENT_STOCK".equals(o.code())).count())
                .as("las perdedoras ven la existencia ya descontada (no un conflicto de versión)").isEqualTo(2);
        assertOnlyBusinessConflicts(outcomes);
        assertThat(onHand(id)).isEqualTo(2);
        assertLedgerBalances(id);
    }

    @Test
    @DisplayName("S8 entradas, salidas y ajustes simultáneos: libro que cuadra, toda entrada se acepta y todo 409 es INSUFFICIENT_STOCK")
    void concurrentMixedMovementsKeepTheLedgerBalanced() throws Exception {
        long id = item("Concurrente 3", "unidad");
        move(id, "ENTRY", 50, "Inicial").andExpect(status().isCreated());
        String token = login("admin");
        AtomicInteger turn = new AtomicInteger();

        List<Outcome> outcomes = runConcurrently(36, () -> {
            int n = turn.getAndIncrement();
            return switch (n % 3) {
                case 0 -> postOutcome(token, id, Map.of("type", "ENTRY", "quantity", 5, "reasonCode", "OTHER"));
                case 1 -> postOutcome(token, id, Map.of("type", "EXIT", "quantity", 7, "reasonCode", "OTHER"));
                default -> postOutcome(token, id, Map.of("type", "ADJUSTMENT", "expectedBefore", 50,
                        "counted", 30 + n, "reasonCode", "OTHER", "reason", "Conteo " + n));
            };
        });

        long accepted = outcomes.stream().filter(o -> o.status() == 201).count();
        assertThat(outcomes).allSatisfy(o -> assertThat(o.status()).isIn(201, 409, 422));
        assertOnlyBusinessConflicts(outcomes);
        // Una entrada nunca puede ser rechazada por una regla: si falla, fue por un conflicto de concurrencia.
        assertThat(outcomes.stream().filter(o -> o.type().equals("ENTRY")))
                .as("toda entrada simultánea se acepta").allSatisfy(o -> assertThat(o.status()).isEqualTo(201));
        assertThat(movementCount(id)).as("un movimiento por cada petición aceptada, ninguno perdido")
                .isEqualTo(accepted + 1);
        assertThat(onHand(id)).isGreaterThanOrEqualTo(0);
        assertLedgerBalances(id);
        // Encadenado: la existencia resultante de cada movimiento es la anterior más su cambio.
        List<Map<String, Object>> chain = jdbcTemplate.queryForList(
                "SELECT quantity_change, quantity_after FROM inventory_movement ORDER BY id");
        long running = 0;
        for (Map<String, Object> m : chain) {
            running += ((Number) m.get("quantity_change")).longValue();
            assertThat(((Number) m.get("quantity_after")).longValue()).isEqualTo(running);
        }
    }

    @Test
    @DisplayName("S8 crear a la vez artículos con el mismo nombre deja uno solo; el resto recibe 409 DUPLICATE")
    void concurrentCreateWithSameNameCreatesOne() throws Exception {
        String token = login("admin");

        List<Outcome> outcomes = runConcurrently(8, () -> {
            try {
                return outcomeOf("CREATE", withToken(token, post(ITEMS), itemBody("Sal", "SUPPLY", "UNIT", "bolsa")));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });

        assertThat(outcomes.stream().filter(o -> o.status() == 201).count()).isEqualTo(1);
        assertThat(outcomes.stream().filter(o -> o.status() != 201))
                .allSatisfy(o -> assertThat(o.status()).as(o.toString()).isEqualTo(409))
                .allSatisfy(o -> assertThat(o.code()).isEqualTo("DUPLICATE"));
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_item", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S8 editar el artículo mientras entran movimientos no da conflictos espurios: todo es 200 o 201")
    void itemEditsAndMovementsNeverConflict() throws Exception {
        long id = item("Concurrente 5", "unidad");
        move(id, "ENTRY", 10, "Inicial").andExpect(status().isCreated());
        String token = login("admin");
        AtomicInteger turn = new AtomicInteger();

        // La etiqueta alterna entre "caja" y "bolsa": cada edición modifica la fila del artículo (y su @Version).
        List<Outcome> outcomes = runConcurrently(24, () -> {
            int n = turn.getAndIncrement();
            return n % 2 == 0
                    ? editOutcome(token, id, "Concurrente 5", n % 4 == 0 ? "caja" : "bolsa")
                    : postOutcome(token, id, Map.of("type", "ENTRY", "quantity", 1, "reasonCode", "OTHER"));
        });

        assertThat(outcomes).allSatisfy(o -> assertThat(o.status()).as(o.toString()).isIn(200, 201));
        assertThat(movementCount(id)).isEqualTo(13);
        assertThat(onHand(id)).isEqualTo(22);
        assertLedgerBalances(id);
    }

    @Test
    @DisplayName("S8 vincular a la vez un producto a dos artículos deja un par (artículo, unidades) coherente")
    void concurrentRelinksKeepOneConsistentPair() throws Exception {
        long a = item("Artículo A", "unidad");
        long b = item("Artículo B", "unidad");
        long product = createProduct("Producto concurrente", "DIRECT");
        String token = login("admin");
        AtomicInteger turn = new AtomicInteger();

        List<Outcome> outcomes = runConcurrently(12, () -> turn.getAndIncrement() % 2 == 0
                ? linkOutcome(token, product, a, 2)
                : linkOutcome(token, product, b, 3));

        assertThat(outcomes).allSatisfy(o -> assertThat(o.status()).as(o.toString()).isEqualTo(200));
        Map<String, Object> state = jdbcTemplate.queryForMap(
                "SELECT inventory_item_id, units_per_sale FROM product WHERE id = ?", product);
        long item = ((Number) state.get("inventory_item_id")).longValue();
        int units = ((Number) state.get("units_per_sale")).intValue();
        assertThat(item == a ? 2 : 3).as("las unidades corresponden al artículo vinculado").isEqualTo(units);
        assertThat(item).isIn(a, b);
    }

    @Test
    @DisplayName("S8 vincular y desactivar el artículo a la vez no se bloquea ni da errores: 200 o 409 ITEM_INACTIVE")
    void linkingWhileDeactivatingNeverFailsOrDeadlocks() throws Exception {
        long item = item("Artículo L", "unidad");
        List<Long> products = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            products.add(createProduct("Producto L" + i, "DIRECT"));
        }
        String token = login("admin");
        AtomicInteger turn = new AtomicInteger();

        List<Outcome> outcomes = runConcurrently(9, () -> {
            int n = turn.getAndIncrement();
            if (n == 8) {
                try {
                    return outcomeOf("DEACTIVATE", withToken(token, patch(ITEMS + "/" + item + "/active"),
                            Map.of("active", false)));
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }
            return linkOutcome(token, products.get(n), item, 1);
        });

        assertThat(outcomes.stream().filter(o -> o.type().equals("DEACTIVATE")))
                .allSatisfy(o -> assertThat(o.status()).isEqualTo(200));
        assertThat(outcomes.stream().filter(o -> o.type().equals("LINK")))
                .allSatisfy(o -> assertThat(o.status()).as(o.toString()).isIn(200, 409));
        assertThat(outcomes.stream().filter(o -> o.type().equals("LINK") && o.status() == 409))
                .allSatisfy(o -> assertThat(o.code()).isEqualTo("ITEM_INACTIVE"));
        long linked = outcomes.stream().filter(o -> o.type().equals("LINK") && o.status() == 200).count();
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM product WHERE inventory_item_id = ?", Long.class,
                item)).as("cada vinculación aceptada quedó guardada").isEqualTo(linked);
        assertThat(row(item).get("active").asBoolean()).isFalse();
    }

    // ---- actualización concurrente del producto (lost update de la vinculación)

    private void staleProductTransaction(long productId, long itemId, Consumer<Product> staleChange) {
        new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
            // Copia del producto leída ANTES de que otro usuario lo vincule al inventario...
            Product stale = entityManager.find(Product.class, productId);
            assertThat(stale.getInventoryItemId()).isNull();
            // En otro hilo: en este mismo hilo el servicio se uniría a la transacción abierta (REQUIRED) y compartiría
            // la misma instancia del producto, sin transacciones intercaladas ni copia obsoleta.
            CompletableFuture.runAsync(() -> {
                try {
                    link(productId, itemId, 3).andExpect(status().isOk());
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }).join();
            // ...y modificada y confirmada DESPUÉS, como haría ProductService.update o setActive.
            staleChange.accept(stale);
        });
    }

    private void assertStillLinked(long productId, long itemId) {
        Map<String, Object> state = jdbcTemplate.queryForMap(
                "SELECT inventory_item_id, units_per_sale FROM product WHERE id = ?", productId);
        assertThat(state.get("inventory_item_id")).as("la vinculación sobrevive a la edición obsoleta").isNotNull();
        assertThat(((Number) state.get("inventory_item_id")).longValue()).isEqualTo(itemId);
        assertThat(((Number) state.get("units_per_sale")).intValue()).isEqualTo(3);
    }

    @Test
    @DisplayName("S8 editar un producto con una copia obsoleta no pierde su vinculación con el inventario")
    void editingAStaleProductKeepsTheLink() throws Exception {
        long item = item("Obsoleto A", "unidad");
        long product = createProduct("Obsoleto 1", "DIRECT");

        staleProductTransaction(product, item, stale -> stale.edit("Obsoleto 1 editado", "otra descripción",
                stale.getCategory(), 6000, stale.getKind()));

        assertStillLinked(product, item);
        assertThat(jdbcTemplate.queryForObject("SELECT name FROM product WHERE id = ?", String.class, product))
                .as("la edición sí se aplicó").isEqualTo("Obsoleto 1 editado");
    }

    @Test
    @DisplayName("S8 retirar un producto con una copia obsoleta no pierde su vinculación con el inventario")
    void retiringAStaleProductKeepsTheLink() throws Exception {
        long item = item("Obsoleto B", "unidad");
        long product = createProduct("Obsoleto 2", "DIRECT");

        staleProductTransaction(product, item, stale -> stale.setActive(false));

        assertStillLinked(product, item);
        assertThat(jdbcTemplate.queryForObject("SELECT active FROM product WHERE id = ?", Boolean.class, product))
                .as("el retiro sí se aplicó").isFalse();
    }
}
