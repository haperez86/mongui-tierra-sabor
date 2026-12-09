package co.mongui.gestion.accounts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import co.mongui.gestion.support.RoleApiIntegrationTest;
import tools.jackson.databind.JsonNode;

/** Paginación de /api/v1/orders contra PostgreSQL real: JPQL con filtros, orden estable y conteo. */
class OrdersPaginationIntegrationTest extends RoleApiIntegrationTest {

    private static final String ORDERS = "/api/v1/orders";
    private long productId;
    private long waiterId;
    private final List<Long> commandIds = new ArrayList<>();

    @BeforeEach
    void seed() {
        waiterId = jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'laura'", Long.class);
        long categoryId = jdbcTemplate.queryForObject(
                "INSERT INTO category (name, position, created_at) VALUES ('Platos', 1, now()) RETURNING id", Long.class);
        productId = jdbcTemplate.queryForObject("""
                INSERT INTO product (name, category_id, price, kind, created_at) VALUES ('Sopa', ?, 4000, 'DISH', now()) RETURNING id
                """, Long.class, categoryId);
        // 45 comandas de hoy, todas en el mismo instante salvo la mesa: el desempate por id debe dar un orden estable.
        Timestamp sentAt = Timestamp.from(Instant.now());
        for (int i = 1; i <= 45; i++) {
            long tableId = jdbcTemplate.queryForObject(
                    "INSERT INTO dining_table (number, capacity, created_at) VALUES (?, 4, now()) RETURNING id", Long.class, i);
            long accountId = jdbcTemplate.queryForObject("""
                    INSERT INTO account (table_id, waiter_id, status, opened_at) VALUES (?, ?, 'OPEN', now()) RETURNING id
                    """, Long.class, tableId, waiterId);
            long commandId = jdbcTemplate.queryForObject("""
                    INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key) VALUES (?, 1, ?, ?, ?) RETURNING id
                    """, Long.class, accountId, sentAt, waiterId, "k-" + i);
            commandIds.add(commandId);
            // las comandas pares tienen un plato READY y uno PENDING (para comprobar que no se repiten con el filtro de estado)
            jdbcTemplate.update("""
                    INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, quantity, status, routes_to_kitchen)
                    VALUES (?, ?, ?, 'Sopa', 4000, 1, ?, true)
                    """, commandId, accountId, productId, i % 2 == 0 ? "READY" : "PENDING");
            if (i % 2 == 0) {
                jdbcTemplate.update("""
                        INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, quantity, status, routes_to_kitchen)
                        VALUES (?, ?, ?, 'Sopa', 4000, 2, 'READY', true)
                        """, commandId, accountId, productId);
            }
        }
    }

    private JsonNode page(String query) throws Exception {
        String body = as("admin", get(ORDERS + query), null).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(body);
    }

    private List<Long> ids(JsonNode page) {
        List<Long> ids = new ArrayList<>();
        page.get("orders").forEach(o -> ids.add(o.get("commandId").asLong()));
        return ids;
    }

    @Test
    @DisplayName("45 comandas en páginas de 20: 3 páginas, sin repetidas ni faltantes, la más reciente primero")
    void pagesWithoutDuplicatesOrGaps() throws Exception {
        List<Long> all = new ArrayList<>();
        for (int p = 0; p < 3; p++) {
            JsonNode page = page("?page=" + p + "&size=20");
            assertThat(page.get("totalElements").asLong()).isEqualTo(45);
            assertThat(page.get("totalPages").asInt()).isEqualTo(3);
            assertThat(page.get("page").asInt()).isEqualTo(p);
            all.addAll(ids(page));
        }
        assertThat(all).hasSize(45).doesNotHaveDuplicates().containsExactlyInAnyOrderElementsOf(commandIds);
        List<Long> newestFirst = new ArrayList<>(commandIds);
        java.util.Collections.reverse(newestFirst);
        assertThat(all).containsExactlyElementsOf(newestFirst); // mismo instante: desempata el id descendente
        assertThat(ids(page("?page=2&size=20"))).hasSize(5);
        assertThat(ids(page("?page=3&size=20"))).isEmpty();
    }

    @Test
    @DisplayName("el filtro de estado cuenta y pagina comandas (no platos): 22 comandas con plato READY aunque tengan dos")
    void statusFilterCountsCommandsOnce() throws Exception {
        JsonNode first = page("?status=READY&page=0&size=10");
        assertThat(first.get("totalElements").asLong()).isEqualTo(22);
        assertThat(first.get("totalPages").asInt()).isEqualTo(3);
        List<Long> all = new ArrayList<>(ids(first));
        all.addAll(ids(page("?status=READY&page=1&size=10")));
        all.addAll(ids(page("?status=READY&page=2&size=10")));
        assertThat(all).hasSize(22).doesNotHaveDuplicates();
        assertThat(page("?table=7").get("totalElements").asLong()).isEqualTo(1);
        assertThat(page("?table=7&status=READY").get("totalElements").asLong()).isZero(); // la 7 es impar: PENDING
    }

    @Test
    @DisplayName("parámetros inválidos: página negativa, tamaño 0 o 51 y mesa 0 son 400; sin parámetros, página 0 de 20")
    void invalidPagingIs400() throws Exception {
        for (String q : List.of("?page=-1", "?size=0", "?size=51", "?table=0", "?page=abc", "?size=abc")) {
            as("admin", get(ORDERS + q), null).andExpect(status().isBadRequest());
        }
        JsonNode defaults = page("");
        assertThat(defaults.get("size").asInt()).isEqualTo(20);
        assertThat(ids(defaults)).hasSize(20);
    }

    @Test
    @DisplayName("solo el administrador consulta pedidos")
    void onlyAdmin() throws Exception {
        for (String role : List.of("camila", "laura", "jorge")) {
            as(role, get(ORDERS), null).andExpect(status().isForbidden());
        }
    }
}
