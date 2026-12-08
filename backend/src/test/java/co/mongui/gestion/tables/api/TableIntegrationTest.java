package co.mongui.gestion.tables.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.support.RoleApiIntegrationTest;
import co.mongui.gestion.tables.application.TablePassService;
import co.mongui.gestion.tables.application.TableService;
import tools.jackson.databind.JsonNode;

/** Mesas, QR, PIN y pase: reglas, permisos, bloqueo atómico y respuestas que no filtran datos. */
class TableIntegrationTest extends RoleApiIntegrationTest {

    private static final String TABLES = "/api/v1/tables";
    private static final String RESOLVE = TABLES + "/resolve";

    @Autowired
    private TablePassService passes;

    private long createTable(int number, int capacity) throws Exception {
        String body = as("admin", post(TABLES), Map.of("number", number, "capacity", capacity))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    private JsonNode access(long id) throws Exception {
        String body = as("admin", get(TABLES + "/" + id + "/qr"), null).andExpect(status().isOk()).andReturn()
                .getResponse().getContentAsString();
        return json.readTree(body);
    }

    private void wrongPin(String token, int number, int times) throws Exception {
        for (int i = 0; i < times; i++) {
            withToken(token, post(RESOLVE), Map.of("number", number, "pin", "0000"));
        }
    }

    // ---- administración

    @Test
    @DisplayName("S4 crear mesa: 201, libre, sin datos de acceso; número y capacidad enteros >0")
    void createTable() throws Exception {
        as("admin", post(TABLES), Map.of("number", 4, "capacity", 6)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.number").value(4)).andExpect(jsonPath("$.capacity").value(6))
                .andExpect(jsonPath("$.active").value(true)).andExpect(jsonPath("$.status").value("FREE"))
                .andExpect(jsonPath("$.qr").doesNotExist()).andExpect(jsonPath("$.pin").doesNotExist());

        for (Map<String, Object> bad : List.of(Map.<String, Object>of("number", 0, "capacity", 2),
                Map.<String, Object>of("number", -1, "capacity", 2), Map.<String, Object>of("number", 5, "capacity", 0),
                Map.<String, Object>of("number", 2.5, "capacity", 2), Map.<String, Object>of("capacity", 2),
                Map.<String, Object>of("number", 5), Map.<String, Object>of("number", 10_000, "capacity", 2),
                Map.<String, Object>of("number", 5, "capacity", 100))) {
            as("admin", post(TABLES), bad).andExpect(status().isBadRequest());
        }
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM dining_table", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S4 número repetido entre mesas activas → 409 TABLE_NUMBER_TAKEN")
    void numberTaken() throws Exception {
        createTable(4, 4);
        as("admin", post(TABLES), Map.of("number", 4, "capacity", 2)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_NUMBER_TAKEN"));
    }

    @Test
    @DisplayName("S4 cambiar la capacidad; el número no cambia")
    void updateCapacity() throws Exception {
        long id = createTable(4, 4);
        as("admin", patch(TABLES + "/" + id), Map.of("capacity", 8)).andExpect(status().isOk())
                .andExpect(jsonPath("$.capacity").value(8)).andExpect(jsonPath("$.number").value(4));
        as("admin", patch(TABLES + "/" + id), Map.of("capacity", 0)).andExpect(status().isBadRequest());
        as("admin", patch(TABLES + "/9999"), Map.of("capacity", 3)).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("S4 reactivar con el número tomado por otra mesa activa → 409; una desactivada puede repetir número")
    void reactivationConflict() throws Exception {
        long first = createTable(4, 4);
        as("admin", patch(TABLES + "/" + first + "/active"), Map.of("active", false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("INACTIVE"));
        long second = createTable(4, 2);

        as("admin", patch(TABLES + "/" + first + "/active"), Map.of("active", true))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("TABLE_NUMBER_TAKEN"));
        assertThat(jdbcTemplate.queryForObject("SELECT active FROM dining_table WHERE id = ?", Boolean.class, first))
                .isFalse();

        as("admin", patch(TABLES + "/" + second + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("admin", patch(TABLES + "/" + first + "/active"), Map.of("active", true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true));
    }

    // ---- listado y permisos

    @Test
    @DisplayName("S4 el admin lista todas; mesero y cajero solo las activas, sin QR ni PIN; la cocina recibe 403")
    void listByRole() throws Exception {
        createTable(2, 2);
        long off = createTable(1, 2);
        as("admin", patch(TABLES + "/" + off + "/active"), Map.of("active", false)).andExpect(status().isOk());

        as("admin", get(TABLES), null).andExpect(status().isOk()).andExpect(jsonPath("$[*].number")
                .value(contains(1, 2)));
        for (String user : new String[] {"laura", "camila"}) {
            String raw = as(user, get(TABLES), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].number").value(2)).andReturn().getResponse().getContentAsString();
            assertThat(raw).doesNotContain("qr").doesNotContain("pin").doesNotContain("MONGUI");
        }
        as("jorge", get(TABLES), null).andExpect(status().isForbidden());
        anonymous(get(TABLES), null).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("S4 gestión, QR y PIN solo del admin: los demás reciben 403 (también con cuerpo inválido)")
    void adminOnly() throws Exception {
        long id = createTable(4, 4);
        for (String user : new String[] {"laura", "camila", "jorge"}) {
            as(user, post(TABLES), Map.of("number", 9, "capacity", 2)).andExpect(status().isForbidden());
            as(user, post(TABLES), Map.of()).andExpect(status().isForbidden());
            as(user, patch(TABLES + "/" + id), Map.of("capacity", 2)).andExpect(status().isForbidden());
            as(user, patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isForbidden());
            as(user, get(TABLES + "/" + id + "/qr"), null).andExpect(status().isForbidden());
            as(user, get(TABLES + "/qr-sheet"), null).andExpect(status().isForbidden());
            as(user, post(TABLES + "/" + id + "/qr/regenerate"), null).andExpect(status().isForbidden());
            as(user, post(TABLES + "/" + id + "/pin/regenerate"), null).andExpect(status().isForbidden());
        }
        anonymous(get(TABLES + "/" + id + "/qr"), null).andExpect(status().isUnauthorized());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM dining_table", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S5 solo el mesero identifica mesas: admin, cajero y cocina reciben 403; sin sesión, 401")
    void resolveOnlyWaiter() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        for (String user : new String[] {"admin", "camila", "jorge"}) {
            as(user, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isForbidden());
            as(user, post(RESOLVE), Map.of()).andExpect(status().isForbidden());
        }
        anonymous(post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isUnauthorized());
        as("laura", post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isOk());
    }

    // ---- QR

    @Test
    @DisplayName("S5 el QR es MONGUI:MESA:<n>:<token>, el PIN tiene 4 dígitos; ambos son estables y no se guardan")
    void accessFormat() throws Exception {
        long id = createTable(12, 4);
        JsonNode access = access(id);

        assertThat(access.get("qr").asString()).matches("^MONGUI:MESA:12:[A-Za-z0-9_-]{22}$");
        assertThat(access.get("pin").asString()).matches("^[1-9][0-9]{3}$");
        assertThat(access.get("pinLocked").asBoolean()).isFalse();
        assertThat(access(id).get("qr").asString()).isEqualTo(access.get("qr").asString());
        assertThat(access(id).get("pin").asString()).isEqualTo(access.get("pin").asString());

        String stored = jdbcTemplate.queryForObject("SELECT t::text FROM dining_table t WHERE id = ?", String.class,
                id);
        assertThat(stored).doesNotContain(access.get("qr").asString().substring("MONGUI:MESA:12:".length()));
    }

    @Test
    @DisplayName("S5 la hoja de QR trae solo mesas activas, por número, con su QR y PIN")
    void qrSheet() throws Exception {
        createTable(3, 2);
        createTable(1, 2);
        long off = createTable(2, 2);
        as("admin", patch(TABLES + "/" + off + "/active"), Map.of("active", false)).andExpect(status().isOk());

        as("admin", get(TABLES + "/qr-sheet"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].number").value(contains(1, 3)))
                .andExpect(jsonPath("$[0].qr").value(org.hamcrest.Matchers.startsWith("MONGUI:MESA:1:")))
                .andExpect(jsonPath("$[0].pin").value(org.hamcrest.Matchers.matchesPattern("[1-9][0-9]{3}")));
    }

    @Test
    @DisplayName("S5 resolver por QR da la mesa y el pase; el QR anterior de una regeneración da 404 QR_INVALID")
    void resolveByQrAndRegenerate() throws Exception {
        long id = createTable(4, 4);
        JsonNode before = access(id);
        String oldQr = before.get("qr").asString();

        as("laura", post(RESOLVE), Map.of("qr", oldQr)).andExpect(status().isOk())
                .andExpect(jsonPath("$.table.id").value(id)).andExpect(jsonPath("$.table.number").value(4))
                .andExpect(jsonPath("$.pass.token").value(org.hamcrest.Matchers.startsWith("MP1.")))
                .andExpect(jsonPath("$.pass.expiresAt").exists());

        // Regenerar el QR: nuevo token, el PIN se mantiene, el QR anterior deja de servir.
        String body = as("admin", post(TABLES + "/" + id + "/qr/regenerate"), null).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode after = json.readTree(body);
        assertThat(after.get("qr").asString()).isNotEqualTo(oldQr);
        assertThat(after.get("pin").asString()).isEqualTo(before.get("pin").asString());

        as("laura", post(RESOLVE), Map.of("qr", oldQr)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("QR_INVALID"));
        as("laura", post(RESOLVE), Map.of("qr", after.get("qr").asString())).andExpect(status().isOk());
    }

    @Test
    @DisplayName("S5 QR mal formado, de una mesa inexistente o con el token adulterado → 404 QR_INVALID")
    void invalidQr() throws Exception {
        long id = createTable(4, 4);
        String qr = access(id).get("qr").asString();
        char last = qr.charAt(qr.length() - 1);
        String forged = qr.substring(0, qr.length() - 1) + (last == 'A' ? 'B' : 'A');

        for (String bad : new String[] {forged, "MONGUI:MESA:5:" + qr.substring(qr.lastIndexOf(':') + 1),
                "basura", "MONGUI:MESA:4:corto", "LACAVA:MESA:4:" + qr.substring(qr.lastIndexOf(':') + 1)}) {
            as("laura", post(RESOLVE), Map.of("qr", bad)).andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("QR_INVALID"));
        }
    }

    @Test
    @DisplayName("S5 desactivar y reactivar: el token anterior nunca vuelve a ser válido; el PIN se conserva")
    void oldTokenNeverValidAgain() throws Exception {
        long id = createTable(4, 4);
        JsonNode original = access(id);
        String oldQr = original.get("qr").asString();

        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        as("laura", post(RESOLVE), Map.of("qr", oldQr)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("QR_INVALID"));

        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", true)).andExpect(status().isOk());
        as("laura", post(RESOLVE), Map.of("qr", oldQr)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("QR_INVALID"));

        JsonNode reactivated = access(id);
        assertThat(reactivated.get("qr").asString()).isNotEqualTo(oldQr);
        assertThat(reactivated.get("pin").asString()).isEqualTo(original.get("pin").asString());
        as("laura", post(RESOLVE), Map.of("qr", reactivated.get("qr").asString())).andExpect(status().isOk());
    }

    private int qrVersion(long id) {
        return jdbcTemplate.queryForObject("SELECT qr_version FROM dining_table WHERE id = ?", Integer.class, id);
    }

    private int pinVersion(long id) {
        return jdbcTemplate.queryForObject("SELECT pin_version FROM dining_table WHERE id = ?", Integer.class, id);
    }

    @Test
    @DisplayName("H-08 una mesa con cuenta abierta no se desactiva: 409, sigue activa y su QR y PIN no cambian")
    void occupiedTableCannotBeDeactivated() throws Exception {
        long id = createTable(6, 4);
        as("laura", post("/api/v1/accounts"), Map.of("tableId", id)).andExpect(status().isCreated());
        String qr = access(id).get("qr").asString();
        String pin = access(id).get("pin").asString();
        int qrVersion = qrVersion(id);
        int pinVersion = pinVersion(id);

        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_HAS_OPEN_ACCOUNT"))
                .andExpect(jsonPath("$.detail").value(TableService.HAS_OPEN_ACCOUNT));

        assertThat(jdbcTemplate.queryForObject("SELECT active FROM dining_table WHERE id = ?", Boolean.class, id))
                .isTrue();
        assertThat(qrVersion(id)).isEqualTo(qrVersion);
        assertThat(pinVersion(id)).isEqualTo(pinVersion);
        assertThat(access(id).get("qr").asString()).isEqualTo(qr);
        assertThat(access(id).get("pin").asString()).isEqualTo(pin);
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM account WHERE table_id = ? AND status = 'OPEN'",
                Long.class, id)).isEqualTo(1);
        as("laura", post(RESOLVE), Map.of("qr", qr)).andExpect(status().isOk());
    }

    @Test
    @DisplayName("H-08 una mesa con cuenta en cobro tampoco se desactiva")
    void paymentRequestedTableCannotBeDeactivated() throws Exception {
        long id = createTable(7, 4);
        String account = as("laura", post("/api/v1/accounts"), Map.of("tableId", id)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        jdbcTemplate.update("UPDATE account SET status = 'PAYMENT_REQUESTED' WHERE id = ?",
                json.readTree(account).get("id").asLong());
        int qrVersion = qrVersion(id);

        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_HAS_OPEN_ACCOUNT"));
        assertThat(qrVersion(id)).isEqualTo(qrVersion);
    }

    @Test
    @DisplayName("H-08 al cerrarse la cuenta la mesa sí se desactiva, y solo un administrador puede")
    void deactivatesOnceAccountIsClosed() throws Exception {
        long id = createTable(8, 4);
        as("laura", post("/api/v1/accounts"), Map.of("tableId", id)).andExpect(status().isCreated());
        as("laura", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isForbidden());
        as("camila", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isForbidden());
        jdbcTemplate.update("UPDATE account SET status = 'CLOSED', closed_at = now() WHERE table_id = ?", id);

        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
    }

    @Test
    @DisplayName("H-09 cada desactivación o reactivación sube la versión del QR exactamente una vez y no toca el PIN")
    void eachStateChangeBumpsQrOnce() throws Exception {
        long id = createTable(9, 4);
        int qr0 = qrVersion(id);
        int pin0 = pinVersion(id);
        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        assertThat(qrVersion(id)).isEqualTo(qr0 + 1);
        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", true)).andExpect(status().isOk());
        assertThat(qrVersion(id)).isEqualTo(qr0 + 2);
        assertThat(pinVersion(id)).isEqualTo(pin0);
        // Consultar el acceso vigente no incrementa nada.
        access(id);
        as("admin", get(TABLES + "/qr-sheet"), null).andExpect(status().isOk());
        assertThat(qrVersion(id)).isEqualTo(qr0 + 2);
    }

    @Test
    @DisplayName("S5 pedir el estado que la mesa ya tiene no cambia nada ni invalida el QR")
    void sameStateIsNoOp() throws Exception {
        long id = createTable(4, 4);
        String qr = access(id).get("qr").asString();
        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", true)).andExpect(status().isOk());
        assertThat(access(id).get("qr").asString()).isEqualTo(qr);
    }

    @Test
    @DisplayName("S5 el token vigente de una mesa desactivada da 409 TABLE_INACTIVE")
    void inactiveTableWithCurrentToken() throws Exception {
        long id = createTable(4, 4);
        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        String qr = access(id).get("qr").asString();

        as("laura", post(RESOLVE), Map.of("qr", qr)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TABLE_INACTIVE"));
    }

    @Test
    @DisplayName("S5 dos mesas con el mismo número (una desactivada): cada QR resuelve a su propia mesa")
    void sameNumberDifferentTables() throws Exception {
        long old = createTable(4, 4);
        String oldQr = access(old).get("qr").asString();
        as("admin", patch(TABLES + "/" + old + "/active"), Map.of("active", false)).andExpect(status().isOk());
        long current = createTable(4, 2);
        String currentQr = access(current).get("qr").asString();

        as("laura", post(RESOLVE), Map.of("qr", currentQr)).andExpect(status().isOk())
                .andExpect(jsonPath("$.table.id").value(current));
        as("laura", post(RESOLVE), Map.of("qr", oldQr)).andExpect(status().isNotFound());
    }

    // ---- PIN

    @Test
    @DisplayName("S7 resolver por número y PIN da la mesa y el pase; regenerar el PIN cambia el PIN y mantiene el QR")
    void resolveByPinAndRegeneratePin() throws Exception {
        long id = createTable(4, 4);
        JsonNode before = access(id);
        as("laura", post(RESOLVE), Map.of("number", 4, "pin", before.get("pin").asString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.table.id").value(id))
                .andExpect(jsonPath("$.pass.token").exists());

        String body = as("admin", post(TABLES + "/" + id + "/pin/regenerate"), null).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode after = json.readTree(body);
        assertThat(after.get("pin").asString()).isNotEqualTo(before.get("pin").asString());
        assertThat(after.get("qr").asString()).isEqualTo(before.get("qr").asString());

        as("laura", post(RESOLVE), Map.of("number", 4, "pin", before.get("pin").asString()))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("PIN_INVALID"));
        as("laura", post(RESOLVE), Map.of("number", 4, "pin", after.get("pin").asString())).andExpect(status().isOk());
        // El QR anterior sigue valiendo: solo cambió el PIN.
        as("laura", post(RESOLVE), Map.of("qr", before.get("qr").asString())).andExpect(status().isOk());
    }

    @Test
    @DisplayName("S7 un PIN equivocado y un número inexistente responden exactamente igual, sin contador de intentos")
    void noEnumeration() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        String wrong = pin.equals("1111") ? "2222" : "1111";

        String wrongPin = as("laura", post(RESOLVE), Map.of("number", 4, "pin", wrong))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("PIN_INVALID"))
                .andReturn().getResponse().getContentAsString();
        String unknownTable = as("laura", post(RESOLVE), Map.of("number", 77, "pin", wrong))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("PIN_INVALID"))
                .andReturn().getResponse().getContentAsString();

        assertThat(json.readTree(wrongPin).get("detail")).isEqualTo(json.readTree(unknownTable).get("detail"));
        assertThat(json.readTree(wrongPin).get("title")).isEqualTo(json.readTree(unknownTable).get("title"));
        assertThat(wrongPin).doesNotContain(pin).doesNotContainIgnoringCase("intento").doesNotContain("/5");
        // Un número que nunca existió no deja ninguna huella.
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM dining_table", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("S7 cada fallo queda guardado aunque la respuesta sea un error (no se deshace con la excepción)")
    void failuresArePersisted() throws Exception {
        long id = createTable(4, 4);
        String token = login("laura");

        wrongPin(token, 4, 2);

        assertThat(jdbcTemplate.queryForObject("SELECT pin_failures FROM dining_table WHERE id = ?", Integer.class,
                id)).isEqualTo(2);
    }

    @Test
    @DisplayName("S7 5 fallos seguidos bloquean 15 minutos: el 5.º ya responde 429 PIN_LOCKED y el PIN correcto tampoco pasa")
    void lockoutAfterFiveFailures() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        String token = login("laura");
        Instant start = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        clock.fixAt(start);

        for (int i = 1; i <= 4; i++) {
            withToken(token, post(RESOLVE), Map.of("number", 4, "pin", "0000"))
                    .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("PIN_INVALID"));
        }
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", "0000"))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("PIN_LOCKED"));
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("PIN_LOCKED"));
        as("admin", get(TABLES + "/" + id + "/qr"), null).andExpect(jsonPath("$.pinLocked").value(true));

        // Los intentos durante el bloqueo no lo extienden: a los 15 minutos justos ya se puede intentar.
        clock.fixAt(start.plus(Duration.ofMinutes(14)));
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isTooManyRequests());
        clock.fixAt(start.plus(Duration.ofMinutes(15)));
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isOk());
        assertThat(jdbcTemplate.queryForObject("SELECT pin_failures FROM dining_table WHERE id = ?", Integer.class,
                id)).isZero();
    }

    @Test
    @DisplayName("S7 un acierto reinicia el contador de fallos")
    void successResetsCounter() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        String token = login("laura");

        wrongPin(token, 4, 4);
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isOk());
        wrongPin(token, 4, 4);
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isOk());
        assertThat(jdbcTemplate.queryForObject("SELECT pin_failures FROM dining_table WHERE id = ?", Integer.class,
                id)).isZero();
    }

    @Test
    @DisplayName("S5 regenerar el QR libera el bloqueo del PIN y mantiene el PIN; regenerar el PIN también lo libera")
    void regenerationReleasesLock() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        String token = login("laura");

        wrongPin(token, 4, 5);
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isTooManyRequests());
        as("admin", post(TABLES + "/" + id + "/qr/regenerate"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.pinLocked").value(false)).andExpect(jsonPath("$.pin").value(pin));
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isOk());

        wrongPin(token, 4, 5);
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isTooManyRequests());
        String newPin = json.readTree(as("admin", post(TABLES + "/" + id + "/pin/regenerate"), null)
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("pin").asString();
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", newPin)).andExpect(status().isOk());
    }

    @Test
    @DisplayName("S7 con el bloqueo vigente en una mesa, otra mesa sigue funcionando")
    void lockIsPerTable() throws Exception {
        createTable(4, 4);
        long other = createTable(5, 4);
        String token = login("laura");

        wrongPin(token, 4, 5);
        withToken(token, post(RESOLVE), Map.of("number", 5, "pin", access(other).get("pin").asString()))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("S7 mesa desactivada → 409 TABLE_INACTIVE sin comparar el PIN y sin contar fallos")
    void inactiveByPin() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        String token = login("laura");

        for (int i = 0; i < 7; i++) {
            withToken(token, post(RESOLVE), Map.of("number", 4, "pin", i % 2 == 0 ? pin : "0000"))
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("TABLE_INACTIVE"));
        }
        assertThat(jdbcTemplate.queryForObject("SELECT pin_failures FROM dining_table WHERE id = ?", Integer.class,
                id)).isZero();
    }

    @Test
    @DisplayName("S7 el contador y el bloqueo son atómicos: 24 intentos fallidos simultáneos dan exactamente 4 PIN_INVALID")
    void concurrentAttemptsAreAtomic() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        String token = login("laura");
        int attempts = 24;
        ExecutorService pool = Executors.newFixedThreadPool(attempts);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        try {
            for (int i = 0; i < attempts; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    return withToken(token, post(RESOLVE), Map.of("number", 4, "pin", "0000")).andReturn()
                            .getResponse().getStatus();
                }));
            }
            start.countDown();
            int invalid = 0;
            int locked = 0;
            for (Future<Integer> result : results) {
                int code = result.get();
                if (code == 422) {
                    invalid++;
                } else if (code == 429) {
                    locked++;
                }
            }
            assertThat(invalid).as("intentos que llegaron a compararse sin bloquear").isEqualTo(4);
            assertThat(locked).isEqualTo(attempts - 4);
        } finally {
            pool.shutdownNow();
        }
        withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isTooManyRequests());
        assertThat(jdbcTemplate.queryForObject("SELECT pin_locked_until IS NOT NULL FROM dining_table WHERE id = ?",
                Boolean.class, id)).isTrue();
    }

    // ---- validación del cuerpo y pase

    @Test
    @DisplayName("S5 resolve exige una sola forma: QR, o número y PIN de 4 dígitos; mezclas, mitades y PIN inválido → 400")
    void resolveValidation() throws Exception {
        long id = createTable(4, 4);
        String qr = access(id).get("qr").asString();
        for (Map<String, Object> bad : List.of(Map.<String, Object>of(),
                Map.<String, Object>of("qr", qr, "number", 4, "pin", "1234"),
                Map.<String, Object>of("number", 4), Map.<String, Object>of("pin", "1234"),
                Map.<String, Object>of("number", 4, "pin", "123"), Map.<String, Object>of("number", 4, "pin", "12345"),
                Map.<String, Object>of("number", 4, "pin", "12a4"), Map.<String, Object>of("qr", " "),
                Map.<String, Object>of("number", 0, "pin", "1234"))) {
            as("laura", post(RESOLVE), bad).andExpect(status().isBadRequest());
        }
        assertThat(jdbcTemplate.queryForObject("SELECT pin_failures FROM dining_table WHERE id = ?", Integer.class,
                id)).isZero();
    }

    @Test
    @DisplayName("S8 el pase de resolve es válido para ese mesero, vence a las 4 horas y se invalida al desactivar la mesa")
    void issuedPass() throws Exception {
        long id = createTable(4, 4);
        String pin = access(id).get("pin").asString();
        String token = login("laura");
        long waiterId = users.findByUsername("laura").orElseThrow().getId();
        Instant start = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        clock.fixAt(start);

        String body = withToken(token, post(RESOLVE), Map.of("number", 4, "pin", pin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.pass.expiresAt").value(start.plus(Duration.ofHours(4)).toString()))
                .andReturn().getResponse().getContentAsString();
        String pass = json.readTree(body).get("pass").get("token").asString();

        assertThat(passes.verify(pass, waiterId)).isEqualTo(id);
        clock.fixAt(start.plus(Duration.ofHours(4)).minusSeconds(1));
        assertThat(passes.verify(pass, waiterId)).isEqualTo(id);

        clock.fixAt(start.plus(Duration.ofHours(1)));
        as("admin", patch(TABLES + "/" + id + "/active"), Map.of("active", false)).andExpect(status().isOk());
        assertThatThrownBy(() -> passes.verify(pass, waiterId)).isInstanceOfSatisfying(BusinessException.class,
                e -> assertThat(e.getProperties()).containsEntry("code", "TABLE_INACTIVE"));
        clock.fixAt(start.plus(Duration.ofHours(4)));
        assertThatThrownBy(() -> passes.verify(pass, waiterId)).isInstanceOfSatisfying(BusinessException.class,
                e -> assertThat(e.getProperties()).containsEntry("code", "PASS_EXPIRED"));
    }
}
