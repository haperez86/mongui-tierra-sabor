package co.mongui.gestion.accounts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.users.domain.Role;

/** E4-1 y E4-2: abrir cuenta, listar y consultar, permisos por rol y mesas ocupadas con su responsable. */
class AccountIntegrationTest extends RoleApiIntegrationTest {

    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final String TABLES = "/api/v1/tables";

    @BeforeEach
    void seedSecondWaiter() {
        users.create("pedro", "Pedro Mesero", "pedro123", Role.WAITER);
    }

    private long createTable(int number) throws Exception {
        String body = as("admin", post(TABLES), Map.of("number", number, "capacity", 4))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    private long open(String waiter, long tableId) throws Exception {
        String body = as(waiter, post(ACCOUNTS), Map.of("tableId", tableId)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    // ---- E4-1 abrir cuenta

    @Test
    @DisplayName("S2 CA-02 abrir cuenta en mesa libre: 201, el mesero queda responsable, versión 1 y total 0")
    void openAccount() throws Exception {
        long table = createTable(4);
        as("laura", post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("OPEN")).andExpect(jsonPath("$.tableId").value(table))
                .andExpect(jsonPath("$.tableNumber").value(4)).andExpect(jsonPath("$.waiterName").value("Laura Gómez"))
                .andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.ticketNumber").isNumber());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM account WHERE status = 'OPEN'", Long.class))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("S2 el número de ticket crece en cada cuenta nueva")
    void ticketNumbersGrow() throws Exception {
        long first = open("laura", createTable(1));
        long second = open("pedro", createTable(2));
        Long t1 = jdbcTemplate.queryForObject("SELECT ticket_number FROM account WHERE id = ?", Long.class, first);
        Long t2 = jdbcTemplate.queryForObject("SELECT ticket_number FROM account WHERE id = ?", Long.class, second);
        assertThat(t2).isGreaterThan(t1);
    }

    @Test
    @DisplayName("S2 CA-03 FA-06 mesa ocupada: 409 TABLE_OCCUPIED con el nombre del responsable, incluso al mismo mesero")
    void occupiedTable() throws Exception {
        long table = createTable(4);
        open("laura", table);
        as("pedro", post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_OCCUPIED"))
                .andExpect(jsonPath("$.waiter").value("Laura Gómez"))
                .andExpect(jsonPath("$.detail").value("La mesa 4 la atiende Laura Gómez"));
        as("laura", post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_OCCUPIED"));
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM account", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S2 mesa inexistente → 404; mesa desactivada → 409 TABLE_INACTIVE; sin tableId → 400")
    void invalidTables() throws Exception {
        as("laura", post(ACCOUNTS), Map.of("tableId", 9999)).andExpect(status().isNotFound());
        long table = createTable(7);
        as("admin", patch(TABLES + "/" + table + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("laura", post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_INACTIVE"));
        as("laura", post(ACCOUNTS), Map.of()).andExpect(status().isBadRequest());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM account", Long.class)).isZero();
    }

    @Test
    @DisplayName("S2 CA-12 dos meseros abren la misma mesa a la vez: una sola cuenta, el otro recibe TABLE_OCCUPIED")
    void simultaneousOpens() throws Exception {
        long table = createTable(4);
        String laura = login("laura");
        String pedro = login("pedro");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (String token : List.of(laura, pedro)) {
                results.add(pool.submit(() -> {
                    start.await();
                    return withToken(token, post(ACCOUNTS), Map.of("tableId", table)).andReturn().getResponse()
                            .getStatus();
                }));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : results) {
                statuses.add(f.get());
            }
            assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM account", Long.class)).isEqualTo(1);
    }

    // ---- permisos

    @Test
    @DisplayName("S6 abrir cuenta es solo del mesero; sin sesión 401; cajero, cocina y admin 403")
    void openPermissions() throws Exception {
        long table = createTable(4);
        anonymous(post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isUnauthorized());
        for (String role : List.of("camila", "jorge", "admin")) {
            as(role, post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isForbidden());
        }
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM account", Long.class)).isZero();
    }

    @Test
    @DisplayName("S6 cocina no lista ni consulta cuentas; sin sesión 401")
    void kitchenCannotRead() throws Exception {
        long id = open("laura", createTable(4));
        anonymous(get(ACCOUNTS), null).andExpect(status().isUnauthorized());
        as("jorge", get(ACCOUNTS), null).andExpect(status().isForbidden());
        as("jorge", get(ACCOUNTS + "/" + id), null).andExpect(status().isForbidden());
    }

    // ---- E4-2 listar y consultar

    @Test
    @DisplayName("S2 el mesero lista solo sus cuentas; cajero y administrador, todas; el filtro por estado funciona")
    void listScopes() throws Exception {
        open("laura", createTable(1));
        open("pedro", createTable(2));
        as("laura", get(ACCOUNTS), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].waiterName").value("Laura Gómez"));
        as("camila", get(ACCOUNTS), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(2)));
        as("admin", get(ACCOUNTS), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(2)));
        as("camila", get(ACCOUNTS).param("status", "OPEN,PAYMENT_REQUESTED"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));
        as("camila", get(ACCOUNTS).param("status", "CLOSED"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
        as("camila", get(ACCOUNTS).param("status", "NOPE"), null).andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("S2 detalle: comandas, platos y total sin los cancelados; el mesero solo ve las suyas")
    void detail() throws Exception {
        long id = open("laura", createTable(4));
        // Datos sembrados directo: la comanda se envía en la tarea de comandas; aquí solo se comprueba la lectura.
        Long product = seedProduct();
        Long command = jdbcTemplate.queryForObject("""
                INSERT INTO command (account_id, sequence, sent_at, sent_by, idempotency_key)
                VALUES (?, 1, now(), (SELECT id FROM app_user WHERE username = 'laura'), 'k1') RETURNING id""", Long.class, id);
        jdbcTemplate.update("""
                INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, quantity,
                    note, status, routes_to_kitchen) VALUES
                (?, ?, ?, 'Sopa', 4000, 2, 'sin sal', 'PENDING', true),
                (?, ?, ?, 'Jugo', 3000, 1, NULL, 'READY', false)""", command, id, product, command, id, product);
        jdbcTemplate.update("""
                INSERT INTO command_item (command_id, account_id, product_id, product_name, unit_price, quantity,
                    status, routes_to_kitchen, cancelled_at) VALUES (?, ?, ?, 'Postre', 5000, 1, 'CANCELLED', true, now())""",
                command, id, product);

        as("camila", get(ACCOUNTS + "/" + id), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(11000)).andExpect(jsonPath("$.table.number").value(4))
                .andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.commands", hasSize(1)))
                .andExpect(jsonPath("$.commands[0].sequence").value(1))
                .andExpect(jsonPath("$.commands[0].items", hasSize(3)))
                .andExpect(jsonPath("$.commands[0].items[0].product").value("Sopa"))
                .andExpect(jsonPath("$.commands[0].items[0].unitPrice").value(4000))
                .andExpect(jsonPath("$.commands[0].items[0].note").value("sin sal"))
                .andExpect(jsonPath("$.commands[0].items[2].status").value("CANCELLED"));
        as("laura", get(ACCOUNTS + "/" + id), null).andExpect(status().isOk());
        as("laura", get(ACCOUNTS), null).andExpect(jsonPath("$[0].total").value(11000));
        as("pedro", get(ACCOUNTS + "/" + id), null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_RESPONSIBLE"));
        as("laura", get(ACCOUNTS + "/9999"), null).andExpect(status().isNotFound());
    }

    private Long seedProduct() {
        jdbcTemplate.update("INSERT INTO category (name, position, created_at) VALUES ('Platos', 0, now())");
        return jdbcTemplate.queryForObject("""
                INSERT INTO product (name, category_id, price, kind, active, created_at)
                VALUES ('Sopa', (SELECT id FROM category LIMIT 1), 4000, 'DISH', true, now()) RETURNING id""",
                Long.class);
    }

    // ---- GET /tables con el responsable (Q3)

    @Test
    @DisplayName("S15 GET /tables: mesa ocupada con el responsable (id y nombre) para mesero, cajero y administrador; libre sin cuenta")
    void tablesShowResponsible() throws Exception {
        long busy = createTable(1);
        createTable(2);
        long id = open("laura", busy);
        Long lauraId = jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = 'laura'", Long.class);
        for (String role : List.of("pedro", "camila", "admin")) {
            var result = as(role, get(TABLES), null).andExpect(status().isOk())
                    .andExpect(jsonPath("$[0].status").value("OCCUPIED"))
                    .andExpect(jsonPath("$[0].account.waiter.id").value(lauraId))
                    .andExpect(jsonPath("$[0].account.waiter.name").value("Laura Gómez"))
                    .andExpect(jsonPath("$[0].account.waiter.username").doesNotExist())
                    .andExpect(jsonPath("$[1].status").value("FREE")).andExpect(jsonPath("$[1].account").doesNotExist());
            // Los datos de la cuenta (para liberar la mesa) los reciben el cajero y el administrador, no el mesero.
            if (role.equals("pedro")) {
                result.andExpect(jsonPath("$[0].account.id").doesNotExist())
                        .andExpect(jsonPath("$[0].account.version").doesNotExist())
                        .andExpect(jsonPath("$[0].account.ticketNumber").doesNotExist())
                        .andExpect(jsonPath("$[0].account.hasOrders").doesNotExist());
            } else {
                result.andExpect(jsonPath("$[0].account.id").value(id))
                        .andExpect(jsonPath("$[0].account.version").value(1))
                        .andExpect(jsonPath("$[0].account.ticketNumber").isNumber())
                        .andExpect(jsonPath("$[0].account.hasOrders").value(false));
            }
        }
    }

    @Test
    @DisplayName("S15 la mesa vuelve a FREE cuando su cuenta se cierra")
    void tableFreeAfterClose() throws Exception {
        long table = createTable(1);
        long id = open("laura", table);
        jdbcTemplate.update("UPDATE account SET status = 'CLOSED', closed_at = now() WHERE id = ?", id);
        as("laura", get(TABLES), null).andExpect(jsonPath("$[0].status").value("FREE"))
                .andExpect(jsonPath("$[0].account").doesNotExist());
        open("pedro", table);
    }

    // ---- E4-3 solicitar cierre y reabrir

    private String statusOf(long id) {
        return jdbcTemplate.queryForObject("SELECT status FROM account WHERE id = ?", String.class, id);
    }

    private long versionOf(long id) {
        return jdbcTemplate.queryForObject("SELECT version FROM account WHERE id = ?", Long.class, id);
    }

    @Test
    @DisplayName("S2 S9 solicitar cierre: PAYMENT_REQUESTED, versión +1, la mesa sigue ocupada y nadie más la abre; reabrir la deja OPEN")
    void requestCloseAndReopen() throws Exception {
        long table = createTable(4);
        long id = open("laura", table);

        as("laura", post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAYMENT_REQUESTED")).andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.id").value(id));
        assertThat(statusOf(id)).isEqualTo("PAYMENT_REQUESTED");
        assertThat(versionOf(id)).isEqualTo(2);
        as("camila", get(TABLES), null).andExpect(jsonPath("$[0].status").value("OCCUPIED"))
                .andExpect(jsonPath("$[0].account.waiter.name").value("Laura Gómez"));
        as("pedro", post(ACCOUNTS), Map.of("tableId", table)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_OCCUPIED"));
        as("laura", get(ACCOUNTS + "/" + id), null).andExpect(jsonPath("$.status").value("PAYMENT_REQUESTED"));
        as("camila", get(ACCOUNTS).param("status", "PAYMENT_REQUESTED"), null).andExpect(jsonPath("$", hasSize(1)));

        as("laura", post(ACCOUNTS + "/" + id + "/reopen"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OPEN")).andExpect(jsonPath("$.version").value(3));
        assertThat(statusOf(id)).isEqualTo("OPEN");
        assertThat(versionOf(id)).isEqualTo(3);
    }

    @Test
    @DisplayName("S2 solo el responsable cambia el estado: otro mesero 403 NOT_RESPONSIBLE; cajero, admin y cocina 403; sin sesión 401; cuenta inexistente 404")
    void closePermissions() throws Exception {
        long id = open("laura", createTable(4));
        as("pedro", post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_RESPONSIBLE"));
        for (String role : List.of("camila", "admin", "jorge")) {
            as(role, post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isForbidden());
            as(role, post(ACCOUNTS + "/" + id + "/reopen"), null).andExpect(status().isForbidden());
        }
        anonymous(post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isUnauthorized());
        assertThat(statusOf(id)).isEqualTo("OPEN");
        assertThat(versionOf(id)).isEqualTo(1);

        as("laura", post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isOk());
        as("pedro", post(ACCOUNTS + "/" + id + "/reopen"), null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_RESPONSIBLE"));
        assertThat(statusOf(id)).isEqualTo("PAYMENT_REQUESTED");
        as("laura", post(ACCOUNTS + "/9999/request-close"), null).andExpect(status().isNotFound());
        as("laura", post(ACCOUNTS + "/9999/reopen"), null).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("S2 estados inválidos: pedir el cierre dos veces o con la cuenta CLOSED → 409 ACCOUNT_NOT_OPEN; reabrir sin cierre pedido → 403 TRANSITION_NOT_ALLOWED; sin cambios")
    void invalidStates() throws Exception {
        long id = open("laura", createTable(4));
        as("laura", post(ACCOUNTS + "/" + id + "/reopen"), null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("TRANSITION_NOT_ALLOWED"));
        assertThat(versionOf(id)).isEqualTo(1);

        as("laura", post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isOk());
        as("laura", post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        assertThat(versionOf(id)).isEqualTo(2);

        jdbcTemplate.update("UPDATE account SET status = 'CLOSED', closed_at = now() WHERE id = ?", id);
        as("laura", post(ACCOUNTS + "/" + id + "/request-close"), null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_OPEN"));
        as("laura", post(ACCOUNTS + "/" + id + "/reopen"), null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("TRANSITION_NOT_ALLOWED"));
        assertThat(statusOf(id)).isEqualTo("CLOSED");
        assertThat(versionOf(id)).isEqualTo(2);
    }

    @Test
    @DisplayName("S5 dos solicitudes de cierre simultáneas: una responde 200 y la otra 409; la versión sube una sola vez")
    void simultaneousCloseRequests() throws Exception {
        long id = open("laura", createTable(4));
        String laura = login("laura");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    return withToken(laura, post(ACCOUNTS + "/" + id + "/request-close"), null).andReturn()
                            .getResponse().getStatus();
                }));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : results) {
                statuses.add(f.get());
            }
            assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        } finally {
            pool.shutdownNow();
        }
        assertThat(statusOf(id)).isEqualTo("PAYMENT_REQUESTED");
        assertThat(versionOf(id)).isEqualTo(2);
    }
}
