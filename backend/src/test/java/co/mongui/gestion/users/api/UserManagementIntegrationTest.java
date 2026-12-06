package co.mongui.gestion.users.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.support.IntegrationTest;
import co.mongui.gestion.users.application.UserService;
import co.mongui.gestion.users.domain.Role;
import tools.jackson.databind.ObjectMapper;

/** Gestión de usuarios: alta, validaciones, activación, contraseñas y permisos. */
class UserManagementIntegrationTest extends IntegrationTest {

    private static final String USERS = "/api/v1/users";

    @Autowired
    private UserService users;

    @Autowired
    private PasswordEncoder encoder;

    private final ObjectMapper json = new ObjectMapper();

    private long adminId;
    private long lauraId;

    @BeforeEach
    void seed() {
        adminId = users.create("admin", "Administrador", "admin123", Role.ADMIN).getId();
        users.create("camila", "Camila Caja", "camila123", Role.CASHIER);
        lauraId = users.create("laura", "Laura Gómez", "laura123", Role.WAITER).getId();
        users.create("jorge", "Jorge Cocina", "jorge123", Role.KITCHEN);
    }

    private String login(String username, String password) throws Exception {
        String body = loginRaw(username, password).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString();
        return json.readTree(body).get("token").asString();
    }

    private ResultActions loginRaw(String username, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", username, "password", password))));
    }

    private ResultActions as(String username, MockHttpServletRequestBuilder request, Object body) throws Exception {
        return withToken(login(username, username + "123"), request, body);
    }

    private ResultActions withToken(String token, MockHttpServletRequestBuilder request, Object body)
            throws Exception {
        request.header("Authorization", "Bearer " + token);
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mockMvc.perform(request);
    }

    private static Map<String, Object> newUser(String username, String name, Object role, String password) {
        return Map.of("username", username, "name", name, "role", role, "password", password);
    }

    @Test
    @DisplayName("CA1 crear: se guarda en minúsculas con BCrypt y GET /users lista activos e inactivos")
    void ca1Create() throws Exception {
        as("admin", post(USERS), newUser("  Andres.R ", "Andrés Rojas", "WAITER", "clave1234"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("andres.r"))
                .andExpect(jsonPath("$.fullName").value("Andrés Rojas"))
                .andExpect(jsonPath("$.role").value("WAITER"))
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.passwordHash").doesNotExist());

        String hash = jdbcTemplate.queryForObject("SELECT password_hash FROM app_user WHERE username = 'andres.r'",
                String.class);
        assertThat(hash).startsWith("$2").isNotEqualTo("clave1234");
        assertThat(encoder.matches("clave1234", hash)).isTrue();

        jdbcTemplate.update("UPDATE app_user SET active = false WHERE username = 'jorge'");
        as("admin", get(USERS), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(5)))
                .andExpect(jsonPath("$[?(@.username=='jorge')].active").value(contains(false)));
    }

    @Test
    @DisplayName("CA1 usuario duplicado sin distinguir mayúsculas → 409 con el mensaje de duplicado")
    void ca1Duplicate() throws Exception {
        as("admin", post(USERS), newUser("LAURA", "Otra Laura", "WAITER", "clave1234"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Ya existe un usuario con ese nombre de usuario."));
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM app_user", Long.class)).isEqualTo(4);
    }

    @Test
    @DisplayName("CA1 validaciones 400 por campo: usuario, nombre, rol y contraseña < 8 o > 72")
    void ca1Validations() throws Exception {
        expectFieldError(newUser("ab", "Nombre", "WAITER", "clave1234"), "username");
        expectFieldError(newUser("a".repeat(31), "Nombre", "WAITER", "clave1234"), "username");
        expectFieldError(newUser("con espacio", "Nombre", "WAITER", "clave1234"), "username");
        expectFieldError(newUser("ñandú", "Nombre", "WAITER", "clave1234"), "username");
        expectFieldError(newUser("nuevo", " ", "WAITER", "clave1234"), "name");
        expectFieldError(newUser("nuevo", "n".repeat(81), "WAITER", "clave1234"), "name");
        expectFieldError(newUser("nuevo", "Nombre", "JEFE", "clave1234"), "role");
        expectFieldError(newUser("nuevo", "Nombre", "WAITER", "corta12"), "password");
        expectFieldError(newUser("nuevo", "Nombre", "WAITER", "p".repeat(73)), "password");
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM app_user", Long.class)).isEqualTo(4);

        as("admin", post(USERS), newUser("tres", "Nombre", "WAITER", "p".repeat(72))).andExpect(status().isCreated());
        as("admin", post(USERS), newUser("a".repeat(30), "Nombre", "WAITER", "12345678"))
                .andExpect(status().isCreated());
    }

    @Test
    @DisplayName("Los cuatro perfiles son asignables: crear un usuario de Preparación (KITCHEN) → 201 y puede iniciar sesión")
    void kitchenRoleIsAssignable() throws Exception {
        as("admin", post(USERS), newUser("cocina2", "Segunda Cocina", "KITCHEN", "clave1234"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("KITCHEN"));
        login("cocina2", "clave1234");
        as("admin", get(USERS), null).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.username=='jorge')].role").value("KITCHEN"));
    }

    private void expectFieldError(Map<String, Object> body, String field) throws Exception {
        as("admin", post(USERS), body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[?(@.field=='" + field + "')]").isNotEmpty());
    }

    @Test
    @DisplayName("CA1 activar y desactivar un usuario")
    void ca1ToggleActive() throws Exception {
        as("admin", patch(USERS + "/" + lauraId + "/active"), Map.of("active", false))
                .andExpect(status().isOk()).andExpect(jsonPath("$.active").value(false));
        assertThat(jdbcTemplate.queryForObject("SELECT active FROM app_user WHERE id = ?", Boolean.class, lauraId))
                .isFalse();
        as("admin", patch(USERS + "/" + lauraId + "/active"), Map.of("active", true))
                .andExpect(status().isOk()).andExpect(jsonPath("$.active").value(true));
        as("admin", patch(USERS + "/99999/active"), Map.of("active", false)).andExpect(status().isNotFound());
        as("admin", patch(USERS + "/" + lauraId + "/active"), Map.of()).andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Un administrador no puede desactivarse a sí mismo → 409, aunque haya otro administrador")
    void adminCannotDeactivateSelf() throws Exception {
        as("admin", patch(USERS + "/" + adminId + "/active"), Map.of("active", false))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("No puedes desactivar tu propia cuenta."));

        long second = users.create("admin2", "Segundo Admin", "admin2123", Role.ADMIN).getId();
        as("admin", patch(USERS + "/" + adminId + "/active"), Map.of("active", false))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("No puedes desactivar tu propia cuenta."));
        as("admin2", patch(USERS + "/" + second + "/active"), Map.of("active", false))
                .andExpect(status().isConflict());
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM app_user WHERE role = 'ADMIN' AND active",
                Long.class)).isEqualTo(2);
        // Reactivarse a sí mismo (ya activo) no es una desactivación.
        as("admin", patch(USERS + "/" + adminId + "/active"), Map.of("active", true)).andExpect(status().isOk());
    }

    @Test
    @DisplayName("No se puede desactivar el último administrador activo → 409 (otro administrador no lo evita)")
    void lastAdminCannotBeDeactivated() throws Exception {
        long second = users.create("admin2", "Segundo Admin", "admin2123", Role.ADMIN).getId();
        as("admin2", patch(USERS + "/" + adminId + "/active"), Map.of("active", false)).andExpect(status().isOk());

        // admin2 es el único activo: ni otra cuenta administradora (id ajeno) puede dejar la base sin administrador.
        assertThatThrownBy(() -> users.setActive(second, false, adminId)).isInstanceOf(BusinessException.class)
                .hasMessage("No se puede desactivar el último administrador activo.");
        assertThat(jdbcTemplate.queryForObject("SELECT active FROM app_user WHERE id = ?", Boolean.class, second))
                .isTrue();
    }

    @Test
    @DisplayName("Desactivación simultánea de dos administradores (cada uno al otro) deja al menos uno activo")
    void concurrentDeactivationLeavesOneAdmin() throws Exception {
        long second = users.create("admin2", "Segundo Admin", "admin2123", Role.ADMIN).getId();
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Boolean>> results = new ArrayList<>();
            long[][] pairs = { { adminId, second }, { second, adminId } };
            for (long[] pair : pairs) {
                Callable<Boolean> task = () -> {
                    start.await();
                    try {
                        users.setActive(pair[0], false, pair[1]);
                        return true;
                    } catch (BusinessException e) {
                        return false;
                    }
                };
                results.add(pool.submit(task));
            }
            start.countDown();
            int succeeded = 0;
            for (Future<Boolean> result : results) {
                succeeded += result.get() ? 1 : 0;
            }
            assertThat(succeeded).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM app_user WHERE role = 'ADMIN' AND active", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA1 restablecer contraseña: la nueva sirve para el login y la vieja no")
    void ca1ResetPassword() throws Exception {
        as("admin", post(USERS + "/" + lauraId + "/password"), Map.of("password", "nueva-clave-1"))
                .andExpect(status().isNoContent());

        loginRaw("laura", "laura123").andExpect(status().isUnauthorized());
        login("laura", "nueva-clave-1");

        as("admin", post(USERS + "/" + lauraId + "/password"), Map.of("password", "corta"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors[0].field").value("password"));
        as("admin", post(USERS + "/99999/password"), Map.of("password", "nueva-clave-1"))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("CA3 usuario desactivado: no inicia sesión (401) y su token deja de servir")
    void ca3InactiveCannotLogin() throws Exception {
        String token = login("laura", "laura123");
        withToken(token, get("/api/v1/auth/me"), null).andExpect(status().isOk());

        as("admin", patch(USERS + "/" + lauraId + "/active"), Map.of("active", false)).andExpect(status().isOk());

        loginRaw("laura", "laura123").andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Usuario o contraseña incorrectos"));
        withToken(token, get("/api/v1/auth/me"), null).andExpect(status().isUnauthorized());

        as("admin", patch(USERS + "/" + lauraId + "/active"), Map.of("active", true)).andExpect(status().isOk());
        login("laura", "laura123");
    }

    @Test
    @DisplayName("CA3 mesero inactivo fuera de /users/waiters")
    void ca3InactiveWaiterNotAssignable() throws Exception {
        as("admin", get(USERS + "/waiters"), null).andExpect(jsonPath("$[*].id").value(contains((int) lauraId)));
        as("admin", patch(USERS + "/" + lauraId + "/active"), Map.of("active", false)).andExpect(status().isOk());

        as("admin", get(USERS + "/waiters"), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    @DisplayName("Cajero, mesero y preparación reciben 403 en la gestión de usuarios")
    void nonAdminForbidden() throws Exception {
        for (String user : List.of("camila", "laura", "jorge")) {
            as(user, get(USERS), null).andExpect(status().isForbidden());
            as(user, post(USERS), newUser("nuevo", "Nombre", "WAITER", "clave1234")).andExpect(status().isForbidden());
            as(user, patch(USERS + "/" + lauraId + "/active"), Map.of("active", false))
                    .andExpect(status().isForbidden());
            as(user, post(USERS + "/" + lauraId + "/password"), Map.of("password", "clave1234"))
                    .andExpect(status().isForbidden());
        }
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM app_user", Long.class)).isEqualTo(4);
    }
}
