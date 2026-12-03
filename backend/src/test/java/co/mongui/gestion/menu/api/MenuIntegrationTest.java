package co.mongui.gestion.menu.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.LinkedHashMap;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import co.mongui.gestion.support.RoleApiIntegrationTest;

/** Menú: categorías y productos, reglas, visibilidad por rol y permisos. */
class MenuIntegrationTest extends RoleApiIntegrationTest {

    private static final String CATEGORIES = "/api/v1/categories";
    private static final String PRODUCTS = "/api/v1/products";

    private static Map<String, Object> category(String name) {
        return Map.of("name", name);
    }

    private static Map<String, Object> product(String name, long categoryId, Object price, String kind) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("description", "Descripción de " + name);
        body.put("categoryId", categoryId);
        body.put("price", price);
        body.put("kind", kind);
        return body;
    }

    private long createCategory(String name) throws Exception {
        String body = as("admin", post(CATEGORIES), category(name)).andExpect(status().isCreated()).andReturn()
                .getResponse().getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    private long createProduct(String name, long categoryId, long price, String kind) throws Exception {
        String body = as("admin", post(PRODUCTS), product(name, categoryId, price, kind))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    // ---- categorías

    @Test
    @DisplayName("S1 crear categoría: 201, descripción opcional, posiciones consecutivas")
    void createCategory() throws Exception {
        as("admin", post(CATEGORIES), Map.of("name", "  Entradas ", "description", "Para empezar"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Entradas"))
                .andExpect(jsonPath("$.description").value("Para empezar"))
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.position").value(0));
        as("admin", post(CATEGORIES), category("Platos fuertes")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.position").value(1))
                .andExpect(jsonPath("$.description").doesNotExist());
    }

    @Test
    @DisplayName("S1 validaciones: nombre vacío o de más de 40 → 400; descripción de más de 120 → 400")
    void categoryValidation() throws Exception {
        as("admin", post(CATEGORIES), category(" ")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("name"));
        as("admin", post(CATEGORIES), category("n".repeat(41))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("name"));
        as("admin", post(CATEGORIES), Map.of("name", "Bien", "description", "d".repeat(121)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors[0].field").value("description"));
        as("admin", post(CATEGORIES), category("n".repeat(40))).andExpect(status().isCreated());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM category", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S1 nombre duplicado sin distinguir mayúsculas → 409 DUPLICATE, al crear y al renombrar")
    void categoryDuplicate() throws Exception {
        createCategory("Bebidas");
        long postres = createCategory("Postres");
        as("admin", post(CATEGORIES), category("BEBIDAS")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE"));
        as("admin", patch(CATEGORIES + "/" + postres), category("bebidas")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE"));
        // Renombrarse a sí misma con otras mayúsculas es válido.
        as("admin", patch(CATEGORIES + "/" + postres), category("POSTRES")).andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("POSTRES"));
    }

    @Test
    @DisplayName("S1 borrar: con productos → 409 IN_USE y sigue existiendo; vacía → 204")
    void deleteCategory() throws Exception {
        long withProducts = createCategory("Con productos");
        long empty = createCategory("Vacía");
        createProduct("Bandeja", withProducts, 30000, "DISH");

        as("admin", delete(CATEGORIES + "/" + withProducts), null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("IN_USE"));
        as("admin", delete(CATEGORIES + "/" + empty), null).andExpect(status().isNoContent());
        as("admin", delete(CATEGORIES + "/" + empty), null).andExpect(status().isNotFound());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM category", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S1 orden: mover abajo y arriba reordena; en los extremos no cambia nada")
    void moveCategory() throws Exception {
        long a = createCategory("A");
        long b = createCategory("B");
        createCategory("C");

        as("admin", post(CATEGORIES + "/" + a + "/move"), Map.of("direction", "DOWN")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name").value(contains("B", "A", "C")));
        as("admin", post(CATEGORIES + "/" + a + "/move"), Map.of("direction", "UP")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name").value(contains("A", "B", "C")));
        as("admin", post(CATEGORIES + "/" + a + "/move"), Map.of("direction", "UP")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name").value(contains("A", "B", "C")));
        as("admin", post(CATEGORIES + "/" + b + "/move"), Map.of("direction", "SIDEWAYS"))
                .andExpect(status().isBadRequest());
        as("admin", get(CATEGORIES), null).andExpect(jsonPath("$[*].name").value(contains("A", "B", "C")))
                .andExpect(jsonPath("$[*].position").value(contains(0, 1, 2)));
    }

    // ---- productos

    @Test
    @DisplayName("S2 crear producto DISH y DIRECT: 201 con categoría, precio entero y tipo")
    void createProduct() throws Exception {
        long cat = createCategory("Platos");
        as("admin", post(PRODUCTS), product("  Bandeja paisa ", cat, 38000, "DISH"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Bandeja paisa"))
                .andExpect(jsonPath("$.categoryName").value("Platos"))
                .andExpect(jsonPath("$.price").value(38000))
                .andExpect(jsonPath("$.kind").value("DISH"))
                .andExpect(jsonPath("$.active").value(true));
        as("admin", post(PRODUCTS), product("Agua", cat, 3000, "DIRECT")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.kind").value("DIRECT"));
    }

    @Test
    @DisplayName("S2 validaciones: precio 0, negativo o decimal, nombre largo, tipo inválido, categoría faltante")
    void productValidation() throws Exception {
        long cat = createCategory("Platos");
        as("admin", post(PRODUCTS), product("Plato", cat, 0, "DISH")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("price"));
        as("admin", post(PRODUCTS), product("Plato", cat, -5, "DISH")).andExpect(status().isBadRequest());
        as("admin", post(PRODUCTS), product("Plato", cat, 2.5, "DISH")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("price"));
        as("admin", post(PRODUCTS), product("p".repeat(61), cat, 1000, "DISH")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("name"));
        as("admin", post(PRODUCTS), product("Plato", cat, 1000, "SEASONAL")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("kind"));
        Map<String, Object> noCategory = product("Plato", cat, 1000, "DISH");
        noCategory.remove("categoryId");
        as("admin", post(PRODUCTS), noCategory).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("categoryId"));
        as("admin", post(PRODUCTS), product("p".repeat(60), cat, 1000, "DISH")).andExpect(status().isCreated());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM product", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S2 categoría inexistente o inactiva → 422; nombre duplicado → 409 DUPLICATE")
    void productRules() throws Exception {
        long cat = createCategory("Platos");
        long off = createCategory("Apagada");
        as("admin", patch(CATEGORIES + "/" + off + "/active"), Map.of("active", false)).andExpect(status().isOk());

        as("admin", post(PRODUCTS), product("Plato", 9999, 1000, "DISH")).andExpect(status().isUnprocessableContent());
        as("admin", post(PRODUCTS), product("Plato", off, 1000, "DISH")).andExpect(status().isUnprocessableContent());
        long id = createProduct("Sancocho", cat, 25000, "DISH");
        as("admin", post(PRODUCTS), product("SANCOCHO", cat, 1000, "DIRECT")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE"));
        // Mover un producto a una categoría inactiva también se rechaza.
        as("admin", patch(PRODUCTS + "/" + id), product("Sancocho", off, 25000, "DISH"))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    @DisplayName("S2 editar precio y retirar/volver a poner en la carta; el producto nunca se borra")
    void editAndRetire() throws Exception {
        long cat = createCategory("Platos");
        long id = createProduct("Ajiaco", cat, 28000, "DISH");

        as("admin", patch(PRODUCTS + "/" + id), product("Ajiaco", cat, 31000, "DISH")).andExpect(status().isOk())
                .andExpect(jsonPath("$.price").value(31000));
        as("admin", patch(PRODUCTS + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
        as("admin", patch(PRODUCTS + "/" + id + "/active"), Map.of("active", true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true));
        as("admin", delete(PRODUCTS + "/" + id), null).andExpect(status().isMethodNotAllowed());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM product", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S2 editar un producto retirado cuya categoría quedó inactiva es válido si no cambia de categoría")
    void editRetiredInInactiveCategory() throws Exception {
        long cat = createCategory("Platos");
        long id = createProduct("Ajiaco", cat, 28000, "DISH");
        as("admin", patch(PRODUCTS + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("admin", patch(CATEGORIES + "/" + cat + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("admin", patch(PRODUCTS + "/" + id), product("Ajiaco", cat, 30000, "DISH")).andExpect(status().isOk());
    }

    // ---- visibilidad y permisos

    @Test
    @DisplayName("S3 la cocina recibe productos SIN el campo precio en la respuesta")
    void kitchenHasNoPrice() throws Exception {
        long cat = createCategory("Platos");
        createProduct("Bandeja", cat, 38000, "DISH");

        String raw = as("jorge", get(PRODUCTS), null).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].name").value("Bandeja"))
                .andExpect(jsonPath("$[0].kind").value("DISH"))
                .andExpect(jsonPath("$[0].price").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        assertThat(raw).doesNotContain("price").doesNotContain("38000");
        // El resto de perfiles sí lo ve.
        for (String user : new String[] {"admin", "laura", "camila"}) {
            as(user, get(PRODUCTS), null).andExpect(status().isOk()).andExpect(jsonPath("$[0].price").value(38000));
        }
    }

    @Test
    @DisplayName("S3 los no administradores solo ven activos (y de categorías activas); el admin ve y filtra todo")
    void visibility() throws Exception {
        long visible = createCategory("Visible");
        long hidden = createCategory("Oculta");
        createProduct("En carta", visible, 1000, "DISH");
        long retired = createProduct("Retirado", visible, 2000, "DISH");
        createProduct("Producto de oculta", hidden, 3000, "DIRECT");
        as("admin", patch(PRODUCTS + "/" + retired + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("admin", patch(CATEGORIES + "/" + hidden + "/active"), Map.of("active", false)).andExpect(status().isOk());

        for (String user : new String[] {"laura", "camila", "jorge"}) {
            as(user, get(PRODUCTS), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].name").value("En carta"));
            // El filtro active=false lo ignoran: siguen viendo solo lo visible.
            as(user, get(PRODUCTS + "?active=false"), null).andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].name").value("En carta"));
            as(user, get(CATEGORIES), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].name").value("Visible"));
            as(user, get(CATEGORIES + "?active=false"), null).andExpect(jsonPath("$", hasSize(1)));
        }
        as("admin", get(PRODUCTS), null).andExpect(jsonPath("$", hasSize(3)));
        // Para el admin el filtro mira el flag propio del producto, no el de su categoría.
        as("admin", get(PRODUCTS + "?active=false"), null)
                .andExpect(jsonPath("$[*].name").value(contains("Retirado")));
        as("admin", get(PRODUCTS + "?active=true"), null)
                .andExpect(jsonPath("$[*].name").value(containsInAnyOrder("En carta", "Producto de oculta")));
        as("admin", get(PRODUCTS + "?categoryId=" + visible), null).andExpect(jsonPath("$", hasSize(2)));
        as("admin", get(CATEGORIES), null).andExpect(jsonPath("$", hasSize(2)));
        as("admin", get(CATEGORIES + "?active=false"), null).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].name").value("Oculta"));
    }

    @Test
    @DisplayName("S3 los productos salen en el orden de la carta: categoría y luego nombre")
    void productOrder() throws Exception {
        long first = createCategory("Primera");
        long second = createCategory("Segunda");
        createProduct("Zeta", first, 1000, "DISH");
        createProduct("Alfa", second, 1000, "DISH");
        createProduct("beta", first, 1000, "DISH");
        as("admin", get(PRODUCTS), null).andExpect(jsonPath("$[*].name").value(contains("beta", "Zeta", "Alfa")));
        as("admin", post(CATEGORIES + "/" + second + "/move"), Map.of("direction", "UP"));
        as("admin", get(PRODUCTS), null).andExpect(jsonPath("$[*].name").value(contains("Alfa", "beta", "Zeta")));
    }

    @Test
    @DisplayName("S3 solo el admin escribe: los demás reciben 403 (también con cuerpo inválido) y sin sesión 401")
    void writePermissions() throws Exception {
        long cat = createCategory("Platos");
        long id = createProduct("Bandeja", cat, 38000, "DISH");
        for (String user : new String[] {"laura", "camila", "jorge"}) {
            as(user, post(CATEGORIES), category("Nueva")).andExpect(status().isForbidden());
            as(user, post(CATEGORIES), Map.of()).andExpect(status().isForbidden());
            as(user, patch(CATEGORIES + "/" + cat), category("Otra")).andExpect(status().isForbidden());
            as(user, patch(CATEGORIES + "/" + cat + "/active"), Map.of("active", false))
                    .andExpect(status().isForbidden());
            as(user, post(CATEGORIES + "/" + cat + "/move"), Map.of("direction", "UP"))
                    .andExpect(status().isForbidden());
            as(user, delete(CATEGORIES + "/" + cat), null).andExpect(status().isForbidden());
            as(user, post(PRODUCTS), Map.of()).andExpect(status().isForbidden());
            as(user, patch(PRODUCTS + "/" + id), product("X", cat, 1, "DISH")).andExpect(status().isForbidden());
            as(user, patch(PRODUCTS + "/" + id + "/active"), Map.of("active", false))
                    .andExpect(status().isForbidden());
        }
        anonymous(get(CATEGORIES), null).andExpect(status().isUnauthorized());
        anonymous(get(PRODUCTS), null).andExpect(status().isUnauthorized());
        anonymous(post(CATEGORIES), category("X")).andExpect(status().isUnauthorized());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM category", Long.class)).isEqualTo(1);
    }
}
