package co.mongui.gestion.inventory.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import java.util.function.Supplier;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;

import co.mongui.gestion.support.RoleApiIntegrationTest;

/**
 * Fase 4A: unidades y conversiones, presentaciones de compra, mínimos y alertas, motivos y conteo físico con
 * {@code expectedBefore}, modos de inventario, recetas y disponibilidad. Contra {@code mongui_test}.
 */
class InventoryUnitsRecipesIntegrationTest extends RoleApiIntegrationTest {

    private static final String INVENTORY = "/api/v1/inventory";
    private static final String ITEMS = INVENTORY + "/items";
    private static final String RECIPES = INVENTORY + "/recipes";
    private static final String LINKS = INVENTORY + "/product-links";

    private long categoryId;

    // ---- ayudas

    private long id(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    private long createProduct(String name) throws Exception {
        if (categoryId == 0) {
            categoryId = id(as("admin", post("/api/v1/categories"), Map.of("name", "Platos")));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("categoryId", categoryId);
        body.put("price", 20000);
        body.put("kind", "DISH");
        return id(as("admin", post("/api/v1/products"), body).andExpect(status().isCreated()));
    }

    private long item(String name, String unitType, String unit) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("itemType", "OTHER");
        body.put("unitType", unitType);
        if (unit != null) {
            body.put("unit", unit);
        }
        return id(as("admin", post(ITEMS), body).andExpect(status().isCreated()));
    }

    private long grams(String name) throws Exception {
        return item(name, "GRAM", null);
    }

    private Map<String, Object> entry(Object quantity, String unit) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "ENTRY");
        body.put("quantity", quantity);
        if (unit != null) {
            body.put("unit", unit);
        }
        body.put("reasonCode", "PURCHASE");
        return body;
    }

    private ResultActions movement(long itemId, Map<String, Object> body) throws Exception {
        return as("admin", post(ITEMS + "/" + itemId + "/movements"), body);
    }

    private void stock(long itemId, Object quantity, String unit) throws Exception {
        movement(itemId, entry(quantity, unit)).andExpect(status().isCreated());
    }

    private Map<String, Object> count(Object expectedBefore, Object counted, String unit) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "ADJUSTMENT");
        body.put("expectedBefore", expectedBefore);
        body.put("counted", counted);
        if (unit != null) {
            body.put("unit", unit);
        }
        body.put("reasonCode", "OTHER");
        body.put("reason", "Conteo físico");
        return body;
    }

    private long onHand(long itemId) {
        return jdbcTemplate.queryForObject("SELECT quantity_on_hand FROM inventory_item WHERE id = ?", Long.class,
                itemId);
    }

    private java.math.BigDecimal onHandExact(long itemId) {
        return jdbcTemplate.queryForObject("SELECT quantity_on_hand FROM inventory_item WHERE id = ?",
                java.math.BigDecimal.class, itemId);
    }

    private long movementCount(long itemId) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM inventory_movement WHERE inventory_item_id = ?",
                Long.class, itemId);
    }

    private ResultActions putRecipe(String user, long productId, Object... itemQuantityUnit) throws Exception {
        List<Map<String, Object>> lines = new ArrayList<>();
        for (int i = 0; i < itemQuantityUnit.length; i += 3) {
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("inventoryItemId", itemQuantityUnit[i]);
            line.put("quantity", itemQuantityUnit[i + 1]);
            if (itemQuantityUnit[i + 2] != null) {
                line.put("unit", itemQuantityUnit[i + 2]);
            }
            lines.add(line);
        }
        return as(user, put(RECIPES + "/" + productId), Map.of("lines", lines));
    }

    private ResultActions putRecipe(long productId, Object... itemQuantityUnit) throws Exception {
        return putRecipe("admin", productId, itemQuantityUnit);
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

    private record Outcome(int status, String code) {
    }

    private Outcome send(String token, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req,
            Object body) {
        try {
            var response = withToken(token, req, body).andReturn().getResponse();
            String text = response.getContentAsString();
            String code = text.isBlank() ? "" : json.readTree(text).path("code").asString("");
            return new Outcome(response.getStatus(), code);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    // ---- unidades y conversión

    @Test
    @DisplayName("S4 el catálogo de unidades expone factores; la libra vale 500 g por defecto")
    void unitsCatalog() throws Exception {
        as("admin", get(INVENTORY + "/units"), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(6)))
                .andExpect(jsonPath("$[?(@.unit=='KG')].factor").value(1000))
                .andExpect(jsonPath("$[?(@.unit=='LB')].factor").value(500))
                .andExpect(jsonPath("$[?(@.unit=='L')].unitType").value("MILLILITER"));
    }

    @Test
    @DisplayName("S4 una entrada en kg y otra en lb se guardan en gramos exactos con la instantánea de lo tecleado")
    void entriesInKilogramsAndPounds() throws Exception {
        long id = grams("Papa");
        movement(id, entry(2.5, "KG")).andExpect(status().isCreated()).andExpect(jsonPath("$.quantityChange").value(2500))
                .andExpect(jsonPath("$.inputQuantity").value(2.5)).andExpect(jsonPath("$.inputLabel").value("kg"))
                .andExpect(jsonPath("$.reasonCode").value("PURCHASE"));
        movement(id, entry(3, "LB")).andExpect(status().isCreated()).andExpect(jsonPath("$.quantityChange").value(1500))
                .andExpect(jsonPath("$.quantityAfter").value(4000));
        movement(id, entry(250, null)).andExpect(status().isCreated()).andExpect(jsonPath("$.inputQuantity").doesNotExist());
        assertThat(onHand(id)).isEqualTo(4250);
    }

    @Test
    @DisplayName("S6 6,85 g entran exactos, con la instantánea tecleada, y salen sin errores de redondeo")
    void decimalQuantitiesAreStoredExactly() throws Exception {
        long id = grams("Azafrán");
        movement(id, entry(6.85, "G")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantityChange").value(6.85)).andExpect(jsonPath("$.quantityAfter").value(6.85))
                .andExpect(jsonPath("$.inputQuantity").value(6.85));
        movement(id, entry(0.1, "G")).andExpect(status().isCreated());
        movement(id, entry(0.2, null)).andExpect(status().isCreated());
        assertThat(onHandExact(id)).isEqualByComparingTo("7.15");
        Map<String, Object> exit = entry(1.85, "G");
        exit.put("type", "EXIT");
        exit.put("reasonCode", "OTHER");
        movement(id, exit).andExpect(status().isCreated()).andExpect(jsonPath("$.quantityAfter").value(5.3));
        assertThat(onHandExact(id)).isEqualByComparingTo("5.3");
        // A physical count accepts decimals too.
        movement(id, count(5.3, 4.25, "G")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.difference").value(-1.05)).andExpect(jsonPath("$.quantityAfter").value(4.25));
    }

    @Test
    @DisplayName("S4 unidad incompatible, más de 3 decimales y fuera de rango se rechazan sin escribir")
    void conversionErrors() throws Exception {
        long grams = grams("Harina");
        long bottles = item("Gaseosa", "UNIT", "botella");
        movement(grams, entry(1, "L")).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("UNIT_INCOMPATIBLE"));
        movement(bottles, entry(1.5, "UNIT")).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("UNIT_INCOMPATIBLE"));
        movement(grams, entry(0.0005, "KG")).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_NOT_EXACT"));
        movement(grams, entry(6.8512, "G")).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_NOT_EXACT"));
        movement(grams, entry(1_000_001, "G")).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_OUT_OF_RANGE"));
        movement(grams, entry(99_999_999_999L, "KG")).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_OUT_OF_RANGE"));
        assertThat(movementCount(grams)).isZero();
        assertThat(movementCount(bottles)).isZero();
    }

    // ---- motivos y campos por tipo

    @Test
    @DisplayName("A3 el motivo es obligatorio y debe corresponder al tipo; el ajuste exige detalle")
    void reasonCatalog() throws Exception {
        long id = grams("Sal");
        Map<String, Object> noReason = new LinkedHashMap<>(entry(10, "G"));
        noReason.remove("reasonCode");
        movement(id, noReason).andExpect(status().isBadRequest());

        Map<String, Object> wrong = new LinkedHashMap<>(entry(10, "G"));
        wrong.put("reasonCode", "WASTE");
        movement(id, wrong).andExpect(status().isUnprocessableContent());
        wrong.put("reasonCode", "NOPE");
        movement(id, wrong).andExpect(status().isBadRequest());

        stock(id, 100, "G");
        Map<String, Object> waste = new LinkedHashMap<>(entry(5, "G"));
        waste.put("type", "EXIT");
        waste.put("reasonCode", "WASTE");
        movement(id, waste).andExpect(status().isCreated()).andExpect(jsonPath("$.reasonCode").value("WASTE"));
        waste.put("reasonCode", "PURCHASE");
        movement(id, waste).andExpect(status().isUnprocessableContent());

        Map<String, Object> noDetail = count(95, 90, "G");
        noDetail.remove("reason");
        movement(id, noDetail).andExpect(status().isUnprocessableContent());
        Map<String, Object> badCode = count(95, 90, "G");
        badCode.put("reasonCode", "PURCHASE");
        movement(id, badCode).andExpect(status().isUnprocessableContent());
        assertThat(onHand(id)).isEqualTo(95);
    }

    @Test
    @DisplayName("S15 cada tipo acepta solo sus campos: FIELD_NOT_ALLOWED")
    void fieldsPerType() throws Exception {
        long id = grams("Aceite");
        stock(id, 100, "G");
        Map<String, Object> adjustWithQuantity = count(100, 90, "G");
        adjustWithQuantity.put("quantity", 10);
        movement(id, adjustWithQuantity).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("FIELD_NOT_ALLOWED"));
        Map<String, Object> entryWithCount = new LinkedHashMap<>(entry(5, "G"));
        entryWithCount.put("counted", 5);
        movement(id, entryWithCount).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("FIELD_NOT_ALLOWED"));
        Map<String, Object> missing = count(100, 90, "G");
        missing.remove("expectedBefore");
        movement(id, missing).andExpect(status().isUnprocessableContent());
        assertThat(onHand(id)).isEqualTo(100);
    }

    // ---- conteo físico con expectedBefore

    @Test
    @DisplayName("S15 el conteo responde expectedBefore, counted, difference y la existencia final")
    void physicalCount() throws Exception {
        long id = grams("Arroz");
        stock(id, 5, "KG");
        movement(id, count(5000, 4200, null)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("ADJUSTMENT")).andExpect(jsonPath("$.reasonCode").value("OTHER"))
                .andExpect(jsonPath("$.expectedBefore").value(5000)).andExpect(jsonPath("$.counted").value(4200))
                .andExpect(jsonPath("$.difference").value(-800)).andExpect(jsonPath("$.quantityChange").value(-800))
                .andExpect(jsonPath("$.quantityAfter").value(4200));
        movement(id, count(4.2, 4.5, "KG")).andExpect(status().isCreated()).andExpect(jsonPath("$.difference").value(300))
                .andExpect(jsonPath("$.inputLabel").value("kg"));
        assertThat(onHand(id)).isEqualTo(4500);
        movement(id, count(4500, 4500, null)).andExpect(status().isUnprocessableContent());
    }

    @Test
    @DisplayName("S18 un conteo desactualizado da 409 COUNT_STALE con la existencia actual y no escribe nada")
    void staleCount() throws Exception {
        long id = grams("Frijol");
        stock(id, 5000, "G");
        long before = movementCount(id);
        movement(id, count(4000, 3000, null)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("COUNT_STALE"))
                .andExpect(jsonPath("$.currentQuantity").value(5000))
                .andExpect(jsonPath("$.expectedBefore").value(4000));
        assertThat(movementCount(id)).isEqualTo(before);
        assertThat(onHand(id)).isEqualTo(5000);
        // COUNT_STALE se evalúa antes que la regla de diferencia cero.
        movement(id, count(4000, 4000, null)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("COUNT_STALE"));
        // Un artículo inactivo sigue admitiendo el conteo.
        as("admin", patch(ITEMS + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        movement(id, count(5000, 4900, null)).andExpect(status().isCreated());
    }

    @Test
    @DisplayName("S18 un COUNT_STALE no consume la clave de idempotencia: reintentar con ella y el valor corregido registra el conteo")
    void staleCountKeepsTheIdempotencyKey() throws Exception {
        long id = grams("Lenteja");
        stock(id, 1000, "G");
        String token = login("admin");
        var stale = post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "count-key-1");
        withToken(token, stale, count(900, 800, null)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("COUNT_STALE"));
        var fresh = post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "count-key-1");
        withToken(token, fresh, count(1000, 800, null)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.difference").value(-200));
        // Y ahora sí, el reintento exacto devuelve la respuesta guardada sin duplicar.
        var replay = post(ITEMS + "/" + id + "/movements").header("Idempotency-Key", "count-key-1");
        withToken(token, replay, count(1000, 800, null)).andExpect(status().isCreated())
                .andExpect(header().string("Idempotency-Replayed", "true"));
        assertThat(onHand(id)).isEqualTo(800);
        assertThat(movementCount(id)).isEqualTo(2);
    }

    @Test
    @DisplayName("S18 diez conteos simultáneos con el mismo expectedBefore: exactamente uno se registra, los demás COUNT_STALE")
    void concurrentCountsRegisterExactlyOne() throws Exception {
        long id = grams("Maíz");
        stock(id, 1000, "G");
        String token = login("admin");
        java.util.concurrent.atomic.AtomicInteger n = new java.util.concurrent.atomic.AtomicInteger();
        List<Outcome> outcomes = runConcurrently(10, () -> send(token, post(ITEMS + "/" + id + "/movements"),
                count(1000, 100 + n.getAndIncrement(), null)));
        assertThat(outcomes.stream().filter(o -> o.status() == 201)).hasSize(1);
        assertThat(outcomes.stream().filter(o -> o.status() == 409)).hasSize(9)
                .allSatisfy(o -> assertThat(o.code()).isEqualTo("COUNT_STALE"));
        assertThat(movementCount(id)).isEqualTo(2);
    }

    @Test
    @DisplayName("S18 un conteo contra salidas simultáneas nunca aplica un conteo viejo y el libro cuadra")
    void countAgainstConcurrentExits() throws Exception {
        long id = grams("Cebolla");
        stock(id, 100, "G");
        String token = login("admin");
        java.util.concurrent.atomic.AtomicInteger n = new java.util.concurrent.atomic.AtomicInteger();
        Map<String, Object> exit = new LinkedHashMap<>(entry(1, "G"));
        exit.put("type", "EXIT");
        exit.put("reasonCode", "OTHER");
        List<Outcome> outcomes = runConcurrently(12, () -> n.getAndIncrement() % 4 == 0
                ? send(token, post(ITEMS + "/" + id + "/movements"), count(100, 50, null))
                : send(token, post(ITEMS + "/" + id + "/movements"), exit));
        assertThat(outcomes).allSatisfy(o -> assertThat(o.status()).isIn(201, 409));
        assertThat(outcomes.stream().filter(o -> o.status() == 409))
                .allSatisfy(o -> assertThat(o.code()).isEqualTo("COUNT_STALE"));
        Long sum = jdbcTemplate.queryForObject(
                "SELECT coalesce(sum(quantity_change), 0) FROM inventory_movement WHERE inventory_item_id = ?",
                Long.class, id);
        assertThat(onHand(id)).isEqualTo(sum);
    }

    // ---- mínimo y alertas

    @Test
    @DisplayName("S7 el mínimo se guarda en base, marca LOW y OUT en el artículo y alimenta /alerts (solo activos)")
    void minimumAndAlerts() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", "Panela");
        body.put("itemType", "OTHER");
        body.put("unitType", "GRAM");
        body.put("minStock", 2);
        body.put("minStockUnit", "KG");
        long low = id(as("admin", post(ITEMS), body).andExpect(status().isCreated())
                .andExpect(jsonPath("$.minStock").value(2000)).andExpect(jsonPath("$.lowLevel").value("OUT")));
        // Con existencia 0 y mínimo definido el artículo está agotado.
        as("admin", get(INVENTORY + "/alerts"), null).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].level").value("OUT"));
        stock(low, 2, "KG");
        as("admin", get(INVENTORY + "/alerts"), null).andExpect(jsonPath("$[0].level").value("LOW"));
        stock(low, 1, "G");
        as("admin", get(INVENTORY + "/alerts"), null).andExpect(jsonPath("$", hasSize(0)));

        long noMin = grams("Sin mínimo");
        as("admin", get(INVENTORY + "/alerts"), null).andExpect(jsonPath("$", hasSize(0)));
        assertThat(noMin).isPositive();

        stock(low, 1, "KG");
        movement(low, count(3001, 10, null)).andExpect(status().isCreated());
        as("admin", get(INVENTORY + "/alerts"), null).andExpect(jsonPath("$[0].itemId").value(low));
        as("admin", patch(ITEMS + "/" + low + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("admin", get(INVENTORY + "/alerts"), null).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    @DisplayName("S7 PATCH reemplaza el cuerpo: sin minStock lo quita; el mínimo inválido se rechaza")
    void minimumReplacedAndValidated() throws Exception {
        long id = grams("Café");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", "Café");
        body.put("itemType", "OTHER");
        body.put("unitType", "GRAM");
        body.put("minStock", 500);
        as("admin", patch(ITEMS + "/" + id), body).andExpect(status().isOk())
                .andExpect(jsonPath("$.minStock").value(500));
        body.remove("minStock");
        as("admin", patch(ITEMS + "/" + id), body).andExpect(status().isOk())
                .andExpect(jsonPath("$.minStock").doesNotExist());
        body.put("minStock", -1);
        as("admin", patch(ITEMS + "/" + id), body).andExpect(status().isUnprocessableContent());
        body.put("minStock", 1_000_000_001L);
        as("admin", patch(ITEMS + "/" + id), body).andExpect(status().isUnprocessableContent());
    }

    // ---- presentaciones

    @Test
    @DisplayName("S10 presentación de compra: CRUD, nombre único por artículo, entrada en bultos y desactivación")
    void presentations() throws Exception {
        long id = grams("Papa pastusa");
        String base = ITEMS + "/" + id + "/presentations";
        long bulto = id(as("admin", post(base), Map.of("name", "Bulto", "quantity", 50, "unit", "KG"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.baseQuantity").value(50000))
                .andExpect(jsonPath("$.baseLabel").value("50 kg")));
        as("admin", post(base), Map.of("name", "bulto", "quantity", 25, "unit", "KG")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_PRESENTATION"));
        as("admin", put(base + "/" + bulto), Map.of("name", "Bulto grande", "quantity", 60, "unit", "KG"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.baseQuantity").value(60000));
        as("admin", put(base + "/" + bulto), Map.of("name", "Bulto grande", "quantity", 60, "unit", "L"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("UNIT_INCOMPATIBLE"));

        Map<String, Object> purchase = new LinkedHashMap<>();
        purchase.put("type", "ENTRY");
        purchase.put("quantity", 3);
        purchase.put("presentationId", bulto);
        purchase.put("reasonCode", "PURCHASE");
        movement(id, purchase).andExpect(status().isCreated()).andExpect(jsonPath("$.quantityChange").value(180000))
                .andExpect(jsonPath("$.inputQuantity").value(3))
                .andExpect(jsonPath("$.inputLabel").value("3 x Bulto grande (60 kg)"));

        as("admin", patch(base + "/" + bulto + "/active"), Map.of("active", false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
        movement(id, purchase).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PRESENTATION_INACTIVE"));
        as("admin", get(base), null).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    @DisplayName("S17 el número de presentaciones respeta floor(1 000 000 / base) y nunca desborda")
    void presentationOverflow() throws Exception {
        long id = grams("Azúcar");
        String base = ITEMS + "/" + id + "/presentations";
        long bulto = id(as("admin", post(base), Map.of("name", "Bulto", "quantity", 50, "unit", "KG"))
                .andExpect(status().isCreated()));
        Map<String, Object> purchase = new LinkedHashMap<>();
        purchase.put("type", "ENTRY");
        purchase.put("presentationId", bulto);
        purchase.put("reasonCode", "PURCHASE");
        purchase.put("quantity", 20);
        movement(id, purchase).andExpect(status().isCreated()).andExpect(jsonPath("$.quantityChange").value(1_000_000));
        purchase.put("quantity", 21);
        movement(id, purchase).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_OUT_OF_RANGE"));
        purchase.put("quantity", 99_999_999_999L);
        movement(id, purchase).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_OUT_OF_RANGE"));
        purchase.put("quantity", 1.5);
        movement(id, purchase).andExpect(status().isUnprocessableContent());
        // Presentaciones inválidas
        as("admin", post(base), Map.of("name", "Enorme", "quantity", 1001, "unit", "KG"))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("QUANTITY_OUT_OF_RANGE"));
        as("admin", post(base), Map.of("name", "Cero", "quantity", 0, "unit", "KG"))
                .andExpect(status().isUnprocessableContent());
        assertThat(onHand(id)).isEqualTo(1_000_000);
    }

    @Test
    @DisplayName("S10 una presentación no se usa en salidas ni con unidad, ni desde otro artículo")
    void presentationRules() throws Exception {
        long a = grams("Artículo A");
        long b = grams("Artículo B");
        long presentation = id(as("admin", post(ITEMS + "/" + a + "/presentations"),
                Map.of("name", "Caja", "quantity", 10, "unit", "KG")).andExpect(status().isCreated()));
        stock(a, 100, "KG");
        Map<String, Object> exit = new LinkedHashMap<>();
        exit.put("type", "EXIT");
        exit.put("quantity", 1);
        exit.put("presentationId", presentation);
        exit.put("reasonCode", "OTHER");
        movement(a, exit).andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("FIELD_NOT_ALLOWED"));
        Map<String, Object> withUnit = new LinkedHashMap<>(entry(1, "KG"));
        withUnit.put("presentationId", presentation);
        movement(a, withUnit).andExpect(status().isUnprocessableContent());
        Map<String, Object> other = new LinkedHashMap<>(entry(1, null));
        other.put("presentationId", presentation);
        movement(b, other).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("S3 la unidad base no cambia si ya hay presentaciones o recetas")
    void unitTypeLockedByPresentationsAndRecipes() throws Exception {
        long withPresentation = grams("Con presentación");
        as("admin", post(ITEMS + "/" + withPresentation + "/presentations"),
                Map.of("name", "Bulto", "quantity", 1, "unit", "KG")).andExpect(status().isCreated());
        Map<String, Object> body = Map.of("name", "Con presentación", "itemType", "OTHER", "unitType", "MILLILITER");
        as("admin", patch(ITEMS + "/" + withPresentation), body).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("UNIT_TYPE_LOCKED"));

        long inRecipe = grams("En receta");
        long product = createProduct("Plato");
        putRecipe(product, inRecipe, 100, "G").andExpect(status().isOk());
        as("admin", patch(ITEMS + "/" + inRecipe), Map.of("name", "En receta", "itemType", "OTHER", "unitType", "UNIT",
                "unit", "u")).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("UNIT_TYPE_LOCKED"));
    }

    // ---- modos y recetas

    @Test
    @DisplayName("S3 una receta convierte unidades, conserva el orden y deja el producto en modo RECIPE")
    void recipeLifecycle() throws Exception {
        long rice = grams("Arroz receta");
        long oil = item("Aceite receta", "MILLILITER", null);
        long product = createProduct("Bandeja");
        putRecipe(product, rice, 0.15, "KG", oil, 20, "ML").andExpect(status().isOk())
                .andExpect(jsonPath("$.productId").value(product))
                .andExpect(jsonPath("$.lines", hasSize(2)))
                .andExpect(jsonPath("$.lines[0].inventoryItemId").value(rice))
                .andExpect(jsonPath("$.lines[0].quantity").value(150))
                .andExpect(jsonPath("$.lines[1].quantity").value(20));
        assertThat(jdbcTemplate.queryForObject("SELECT stock_mode FROM product WHERE id = ?", String.class, product))
                .isEqualTo("RECIPE");
        as("admin", get(RECIPES + "/" + product), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.lines", hasSize(2)));
        as("admin", get(RECIPES), null).andExpect(jsonPath("$", hasSize(1)));

        // Editar reemplaza las líneas (no se acumulan) y no toca movimientos.
        stock(rice, 1, "KG");
        long movements = movementCount(rice);
        putRecipe(product, rice, 200, "G").andExpect(status().isOk()).andExpect(jsonPath("$.lines", hasSize(1)));
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM recipe_line WHERE product_id = ?", Long.class,
                product)).isEqualTo(1);
        assertThat(movementCount(rice)).isEqualTo(movements);

        as("admin", delete(RECIPES + "/" + product), null).andExpect(status().isNoContent());
        assertThat(jdbcTemplate.queryForObject("SELECT stock_mode FROM product WHERE id = ?", String.class, product))
                .isEqualTo("NONE");
        as("admin", get(RECIPES + "/" + product), null).andExpect(status().isNotFound());
        as("admin", delete(RECIPES + "/" + product), null).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("S12 validación de la receta: 1 a 30 líneas, sin repetir, solo activos, cantidades exactas y en rango")
    void recipeValidation() throws Exception {
        long a = grams("Ingrediente A");
        long b = grams("Ingrediente B");
        long product = createProduct("Plato validado");
        putRecipe(product).andExpect(status().isUnprocessableContent());
        putRecipe(product, a, 10, "G", a, 20, "G").andExpect(status().isUnprocessableContent());
        putRecipe(product, a, 0, "G").andExpect(status().isUnprocessableContent());
        putRecipe(product, a, 1_000_001, "G").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_OUT_OF_RANGE"));
        putRecipe(product, a, 1, "L").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("UNIT_INCOMPATIBLE"));
        putRecipe(product, a, 0.0005, "KG").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("QUANTITY_NOT_EXACT"));
        putRecipe(product, 999_999L, 1, "G").andExpect(status().isNotFound());

        as("admin", patch(ITEMS + "/" + b + "/active"), Map.of("active", false)).andExpect(status().isOk());
        putRecipe(product, a, 10, "G", b, 5, "G").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ITEM_INACTIVE"));

        List<Object> many = new ArrayList<>();
        for (int i = 0; i < 31; i++) {
            many.add(grams("Masivo " + i));
            many.add(1);
            many.add("G");
        }
        putRecipe(product, many.toArray()).andExpect(status().isUnprocessableContent());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM recipe_line", Long.class)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT stock_mode FROM product WHERE id = ?", String.class, product))
                .isEqualTo("NONE");
    }

    @Test
    @DisplayName("A5 MODE_CONFLICT: receta sobre un producto vinculado, vínculo sobre un producto con receta y desvincular una receta")
    void modeConflicts() throws Exception {
        long item = grams("Modo");
        long linked = createProduct("Vinculado");
        long recipe = createProduct("Con receta");
        as("admin", put(LINKS + "/" + linked), Map.of("inventoryItemId", item, "unitsPerSale", 1))
                .andExpect(status().isOk());
        assertThat(jdbcTemplate.queryForObject("SELECT stock_mode FROM product WHERE id = ?", String.class, linked))
                .isEqualTo("ITEM");
        putRecipe(linked, item, 10, "G").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MODE_CONFLICT"));

        putRecipe(recipe, item, 10, "G").andExpect(status().isOk());
        as("admin", put(LINKS + "/" + recipe), Map.of("inventoryItemId", item, "unitsPerSale", 1))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("MODE_CONFLICT"));
        as("admin", delete(LINKS + "/" + recipe), null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MODE_CONFLICT"));

        // Desvincular un ITEM lo deja en NONE y ya admite receta.
        as("admin", delete(LINKS + "/" + linked), null).andExpect(status().isNoContent());
        assertThat(jdbcTemplate.queryForObject("SELECT stock_mode FROM product WHERE id = ?", String.class, linked))
                .isEqualTo("NONE");
        putRecipe(linked, item, 10, "G").andExpect(status().isOk());
    }

    @Test
    @DisplayName("S3 dos recetas simultáneas con ingredientes en común terminan sin interbloqueo")
    void concurrentRecipesDoNotDeadlock() throws Exception {
        long a = grams("Común A");
        long b = grams("Común B");
        long p1 = createProduct("Plato 1");
        long p2 = createProduct("Plato 2");
        String token = login("admin");
        List<Outcome> outcomes = runConcurrently(8, () -> {
            boolean first = Thread.currentThread().threadId() % 2 == 0;
            long product = first ? p1 : p2;
            List<Map<String, Object>> lines = first
                    ? List.of(Map.of("inventoryItemId", a, "quantity", 10, "unit", "G"),
                            Map.of("inventoryItemId", b, "quantity", 10, "unit", "G"))
                    : List.of(Map.of("inventoryItemId", b, "quantity", 5, "unit", "G"),
                            Map.of("inventoryItemId", a, "quantity", 5, "unit", "G"));
            return send(token, put(RECIPES + "/" + product), Map.of("lines", lines));
        });
        assertThat(outcomes).allSatisfy(o -> assertThat(o.status()).isEqualTo(200));
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM recipe_line WHERE product_id = ?", Long.class, p1))
                .isLessThanOrEqualTo(2);
    }

    @Test
    @DisplayName("S3 PUT simultáneos sobre el mismo producto con ingredientes distintos: todos 200 y la receta final es exactamente una de las enviadas")
    void concurrentPutsOnTheSameProductSerialize() throws Exception {
        long a = grams("Mismo A");
        long b = grams("Mismo B");
        long product = createProduct("Plato compartido");
        String token = login("admin");
        java.util.concurrent.atomic.AtomicInteger n = new java.util.concurrent.atomic.AtomicInteger();
        List<Outcome> outcomes = runConcurrently(16, () -> {
            long item = n.getAndIncrement() % 2 == 0 ? a : b;
            return send(token, put(RECIPES + "/" + product),
                    Map.of("lines", List.of(Map.of("inventoryItemId", item, "quantity", 10, "unit", "G"))));
        });
        assertThat(outcomes).allSatisfy(o -> assertThat(o.status()).isEqualTo(200));
        List<Long> stored = jdbcTemplate.queryForList(
                "SELECT inventory_item_id FROM recipe_line WHERE product_id = ?", Long.class, product);
        assertThat(stored).as("la receta final es una sola, nunca la mezcla de dos").hasSize(1);
    }

    // ---- disponibilidad

    @Test
    @DisplayName("S6 disponibilidad: sin control, por artículo y por receta, con porciones y artículo limitante")
    void availability() throws Exception {
        long rice = grams("Arroz disp");
        long meat = grams("Carne disp");
        long drink = item("Gaseosa disp", "UNIT", "botella");
        long free = createProduct("Sin control");
        long direct = createProduct("Gaseosa");
        long dish = createProduct("Bandeja disp");
        stock(rice, 1000, "G");
        stock(meat, 450, "G");
        stock(drink, 7, "UNIT");
        as("admin", put(LINKS + "/" + direct), Map.of("inventoryItemId", drink, "unitsPerSale", 2))
                .andExpect(status().isOk());
        putRecipe(dish, rice, 100, "G", meat, 200, "G").andExpect(status().isOk());

        var result = as("admin", get(INVENTORY + "/availability"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[?(@.productId==" + free + ")].portions").value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.nullValue())))
                .andExpect(jsonPath("$[?(@.productId==" + free + ")].available").value(true))
                .andExpect(jsonPath("$[?(@.productId==" + direct + ")].portions").value(3))
                .andExpect(jsonPath("$[?(@.productId==" + dish + ")].portions").value(2))
                .andExpect(jsonPath("$[?(@.productId==" + dish + ")].limitingItem.itemId").value((int) meat));
        assertThat(result).isNotNull();

        // Agotar un ingrediente: 0 porciones, available=false.
        movement(meat, count(450, 0, null)).andExpect(status().isCreated());
        as("admin", get(INVENTORY + "/availability"), null)
                .andExpect(jsonPath("$[?(@.productId==" + dish + ")].portions").value(0))
                .andExpect(jsonPath("$[?(@.productId==" + dish + ")].available").value(false))
                .andExpect(jsonPath("$[?(@.productId==" + dish + ")].reason").value("OUT_OF_STOCK"));
    }

    @Test
    @DisplayName("S16 un ingrediente inactivo da portions=0, available=false y reason=ITEM_INACTIVE")
    void availabilityWithInactiveIngredient() throws Exception {
        long rice = grams("Arroz inactivo");
        long meat = grams("Carne inactiva");
        long dish = createProduct("Plato inactivo");
        stock(rice, 100_000, "G");
        stock(meat, 100_000, "G");
        putRecipe(dish, rice, 100, "G", meat, 100, "G").andExpect(status().isOk());
        as("admin", patch(ITEMS + "/" + meat + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("admin", get(INVENTORY + "/availability"), null)
                .andExpect(jsonPath("$[0].portions").value(0)).andExpect(jsonPath("$[0].available").value(false))
                .andExpect(jsonPath("$[0].reason").value("ITEM_INACTIVE"))
                .andExpect(jsonPath("$[0].limitingItem.itemId").value((int) meat));
    }

    @Test
    @DisplayName("S6 solo los productos publicados cuentan, y /menu/availability llega a los cuatro perfiles sin cantidades")
    void menuAvailabilityByRole() throws Exception {
        long item = grams("Para menú");
        long shown = createProduct("Publicado");
        long hidden = createProduct("Retirado");
        as("admin", put(LINKS + "/" + shown), Map.of("inventoryItemId", item, "unitsPerSale", 10))
                .andExpect(status().isOk());
        as("admin", put(LINKS + "/" + hidden), Map.of("inventoryItemId", item, "unitsPerSale", 10))
                .andExpect(status().isOk());
        as("admin", patch("/api/v1/products/" + hidden + "/active"), Map.of("active", false)).andExpect(status().isOk());

        for (String user : List.of("admin", "camila", "laura", "jorge")) {
            as(user, get("/api/v1/menu/availability"), null).andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].productId").value(shown))
                    .andExpect(jsonPath("$[0].available").value(false))
                    .andExpect(jsonPath("$[0].reason").value("OUT_OF_STOCK"))
                    .andExpect(jsonPath("$[0].portions").doesNotExist())
                    .andExpect(jsonPath("$[0].limitingItem").doesNotExist());
        }
        anonymous(get("/api/v1/menu/availability"), null).andExpect(status().isUnauthorized());
        for (String user : List.of("camila", "laura", "jorge")) {
            as(user, get(INVENTORY + "/availability"), null).andExpect(status().isForbidden());
            as(user, get(INVENTORY + "/alerts"), null).andExpect(status().isForbidden());
            as(user, get(INVENTORY + "/units"), null).andExpect(status().isForbidden());
            as(user, get(RECIPES), null).andExpect(status().isForbidden());
            as(user, get(ITEMS + "/" + item + "/presentations"), null).andExpect(status().isForbidden());
        }
    }

    @Test
    @DisplayName("H2 la unidad base tampoco cambia si hay un producto vinculado al artículo, aunque no tenga movimientos")
    void unitTypeLockedByLinkedProduct() throws Exception {
        long bottles = item("Botella vinculada", "UNIT", "botella");
        long product = createProduct("Gaseosa vinculada");
        as("admin", put(LINKS + "/" + product), Map.of("inventoryItemId", bottles, "unitsPerSale", 1))
                .andExpect(status().isOk());
        assertThat(movementCount(bottles)).isZero();
        Map<String, Object> toGrams = Map.of("name", "Botella vinculada", "itemType", "OTHER", "unitType", "GRAM");
        as("admin", patch(ITEMS + "/" + bottles), toGrams).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("UNIT_TYPE_LOCKED"));
        assertThat(jdbcTemplate.queryForObject("SELECT unit_type FROM inventory_item WHERE id = ?", String.class,
                bottles)).isEqualTo("UNIT");
        // Sin el vínculo el cambio vuelve a ser posible (nada depende de la unidad).
        as("admin", delete(LINKS + "/" + product), null).andExpect(status().isNoContent());
        as("admin", patch(ITEMS + "/" + bottles), toGrams).andExpect(status().isOk())
                .andExpect(jsonPath("$.unitType").value("GRAM"));
    }

    @Test
    @DisplayName("H1 /product-modes da el modo real de todos los productos, también los retirados, y solo al administrador")
    void productModesCoverUnpublishedProducts() throws Exception {
        long item = grams("Para modos");
        long recipe = createProduct("Receta retirada");
        long linked = createProduct("Vinculado retirado");
        long free = createProduct("Sin control retirado");
        putRecipe(recipe, item, 10, "G").andExpect(status().isOk());
        as("admin", put(LINKS + "/" + linked), Map.of("inventoryItemId", item, "unitsPerSale", 1))
                .andExpect(status().isOk());
        for (long id : new long[] { recipe, linked, free }) {
            as("admin", patch("/api/v1/products/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        }
        // Retirados: no figuran en la disponibilidad publicada, pero su modo real sí se conoce.
        as("admin", get(INVENTORY + "/availability"), null).andExpect(jsonPath("$", hasSize(0)));
        as("admin", get(INVENTORY + "/product-modes"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[?(@.productId==" + recipe + ")].stockMode").value("RECIPE"))
                .andExpect(jsonPath("$[?(@.productId==" + linked + ")].stockMode").value("ITEM"))
                .andExpect(jsonPath("$[?(@.productId==" + free + ")].stockMode").value("NONE"));
        for (String user : List.of("camila", "laura", "jorge")) {
            as(user, get(INVENTORY + "/product-modes"), null).andExpect(status().isForbidden());
        }
        anonymous(get(INVENTORY + "/product-modes"), null).andExpect(status().isUnauthorized());
    }

    // ---- migración y datos previos

    @Test
    @DisplayName("S8 el esquema V8 impide un movimiento con motivo incoherente y una receta sobre un producto que no está en RECIPE")
    void databaseGuarantees() throws Exception {
        long item = grams("Base");
        long product = createProduct("Producto base");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO recipe_line (product_id, inventory_item_id, quantity, position) VALUES (?, ?, 10, 0)",
                product, item)).isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        stock(item, 10, "G");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbcTemplate.update(
                "UPDATE product SET stock_mode = 'ITEM' WHERE id = ?", product))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        putRecipe(product, item, 10, "G").andExpect(status().isOk());
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbcTemplate.update(
                "UPDATE product SET stock_mode = 'NONE' WHERE id = ?", product))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbcTemplate.update(
                "UPDATE inventory_movement SET reason_code = 'WASTE'"))
                .isInstanceOf(org.springframework.dao.DataAccessException.class);
    }
}
