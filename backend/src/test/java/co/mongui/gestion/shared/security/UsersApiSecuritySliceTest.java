package co.mongui.gestion.shared.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import co.mongui.gestion.auth.application.ActiveUserAuthenticationConverter;
import co.mongui.gestion.auth.application.AuthService;
import co.mongui.gestion.inventory.application.AvailabilityService;
import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.application.PresentationService;
import co.mongui.gestion.inventory.application.ProductLinkService;
import co.mongui.gestion.inventory.application.RecipeService;
import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.menu.application.CategoryService;
import co.mongui.gestion.menu.application.ProductService;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
import co.mongui.gestion.tables.application.TableResolveService;
import co.mongui.gestion.tables.application.TableService;
import co.mongui.gestion.users.application.UserService;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;

/**
 * Seguridad de la API de usuarios sin base de datos: SecurityConfig real, servicios simulados y tokens simulados con
 * {@code ROLE_*} (el rol real sale de la BD en {@code ActiveUserAuthenticationConverter}, probado aparte).
 */
@WebMvcTest
@Import({ SecurityConfig.class, ProblemSecurityHandlers.class })
class UsersApiSecuritySliceTest {

    private static final String USERS = "/api/v1/users";
    private static final String NEW_USER = "{\"username\":\"nuevo\",\"name\":\"Nombre\",\"role\":\"WAITER\",\"password\":\"clave1234\"}";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private UserService userService;

    @MockitoBean
    private AuthService authService;

    // El slice carga todos los controladores: los de menú necesitan sus servicios (no se prueban aquí).
    @MockitoBean
    private CategoryService categoryService;

    @MockitoBean
    private ProductService productService;

    @MockitoBean
    private TableService tableService;

    @MockitoBean
    private TableResolveService tableResolveService;

    @MockitoBean
    private InventoryService inventoryService;

    @MockitoBean
    private ProductLinkService productLinkService;

    @MockitoBean
    private PresentationService presentationService;

    @MockitoBean
    private RecipeService recipeService;

    @MockitoBean
    private AvailabilityService availabilityService;

    @MockitoBean
    private UnitConversion unitConversion;

    @MockitoBean
    private IdempotencyService idempotencyService;

    @MockitoBean
    private JdbcTemplate jdbcTemplate;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private ActiveUserAuthenticationConverter converter;

    private static RequestPostProcessor as(String role) {
        return jwt().jwt(j -> j.subject("5")).authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }

    private ResultActions call(MockHttpServletRequestBuilder request, RequestPostProcessor auth, String body)
            throws Exception {
        if (auth != null) {
            request.with(auth);
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mockMvc.perform(request);
    }

    private static List<MockHttpServletRequestBuilder> adminOnlyRequests() {
        return List.of(get(USERS), post(USERS), patch(USERS + "/7/active"), post(USERS + "/7/password"));
    }

    private static String bodyFor(MockHttpServletRequestBuilder request, int index) {
        return switch (index) {
            case 0 -> null;
            case 1 -> NEW_USER;
            case 2 -> "{\"active\":false}";
            default -> "{\"password\":\"clave1234\"}";
        };
    }

    static Stream<String> nonAdminRoles() {
        return Stream.of("CASHIER", "WAITER", "KITCHEN");
    }

    @ParameterizedTest
    @MethodSource("nonAdminRoles")
    @DisplayName("P1 cajero, mesero y preparación reciben 403 en cada endpoint de gestión y el servicio no se invoca")
    void nonAdminsAreForbiddenAndServiceIsNeverCalled(String role) throws Exception {
        List<MockHttpServletRequestBuilder> requests = adminOnlyRequests();
        for (int i = 0; i < requests.size(); i++) {
            call(requests.get(i), as(role), bodyFor(requests.get(i), i)).andExpect(status().isForbidden());
        }
        verifyNoInteractions(userService);
    }

    @Test
    @DisplayName("P1 /users/waiters: solo ADMIN y CASHIER; mesero y preparación 403")
    void waitersListRoles() throws Exception {
        when(userService.activeWaiters()).thenReturn(List.of());
        call(get(USERS + "/waiters"), as("ADMIN"), null).andExpect(status().isOk());
        call(get(USERS + "/waiters"), as("CASHIER"), null).andExpect(status().isOk());
        call(get(USERS + "/waiters"), as("WAITER"), null).andExpect(status().isForbidden());
        call(get(USERS + "/waiters"), as("KITCHEN"), null).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("P1 ADMIN accede a los cuatro endpoints de gestión")
    void adminSucceeds() throws Exception {
        AppUser user = new AppUser("nuevo", "Nombre", "hash", Role.WAITER, Instant.EPOCH);
        when(userService.findAll()).thenReturn(List.of(user));
        when(userService.create(any(), any(), any(), any())).thenReturn(user);
        when(userService.setActive(anyLong(), anyBoolean(), anyLong())).thenReturn(user);

        call(get(USERS), as("ADMIN"), null).andExpect(status().isOk());
        call(post(USERS), as("ADMIN"), NEW_USER).andExpect(status().isCreated());
        call(patch(USERS + "/7/active"), as("ADMIN"), "{\"active\":false}").andExpect(status().isOk());
        call(post(USERS + "/7/password"), as("ADMIN"), "{\"password\":\"clave1234\"}")
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("P1 sin token todos los endpoints de usuarios dan 401 y el servicio no se invoca")
    void anonymousIsUnauthorized() throws Exception {
        List<MockHttpServletRequestBuilder> requests = adminOnlyRequests();
        for (int i = 0; i < requests.size(); i++) {
            call(requests.get(i), null, bodyFor(requests.get(i), i)).andExpect(status().isUnauthorized());
        }
        call(get(USERS + "/waiters"), null, null).andExpect(status().isUnauthorized());
        verifyNoInteractions(userService);
    }

    private static final String INVALID_NEW_USER = "{\"username\":\"ab\",\"name\":\" \",\"role\":null}";

    @ParameterizedTest
    @MethodSource("nonAdminRoles")
    @DisplayName("P2 sin permiso y con cuerpo inválido en POST /users: 403 antes de validar; nada de la validación se filtra")
    void authorizationRunsBeforeBodyValidation(String role) throws Exception {
        String body = call(post(USERS), as(role), INVALID_NEW_USER)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errors").doesNotExist())
                .andReturn().getResponse().getContentAsString();

        assertThat(body).doesNotContain("username").doesNotContain("co.mongui").doesNotContain("Exception")
                .doesNotContain("SELECT").doesNotContain("at java");
        verifyNoInteractions(userService);
    }

    @Test
    @DisplayName("P2 el administrador con cuerpo inválido sigue recibiendo 400 con los mensajes de validación")
    void adminStillGetsValidationErrors() throws Exception {
        call(post(USERS), as("ADMIN"), INVALID_NEW_USER)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors").isArray());
        verifyNoInteractions(userService);
    }

    @Test
    @DisplayName("P2 sin token y con cuerpo inválido: 401, no 400")
    void anonymousWithInvalidBodyIsUnauthorized() throws Exception {
        call(post(USERS), null, INVALID_NEW_USER).andExpect(status().isUnauthorized());
        verifyNoInteractions(userService);
    }

    @ParameterizedTest
    @MethodSource("nonAdminRoles")
    @DisplayName("P2 la regla por ruta cubre todo /users/**: barra final y subrutas inexistentes dan 403, no 404")
    void routeRuleCoversEveryPathUnderUsers(String role) throws Exception {
        call(get(USERS + "/"), as(role), null).andExpect(status().isForbidden());
        call(get(USERS + "/7/inexistente"), as(role), null).andExpect(status().isForbidden());
        call(post(USERS + "/waiters"), as(role), "{}").andExpect(status().isForbidden());
        verifyNoInteractions(userService);
    }

    @Test
    @DisplayName("P2 /users/waiters sigue abierto a ADMIN y CASHIER por la regla por ruta")
    void waitersListStaysOpenToAdminAndCashier() throws Exception {
        when(userService.activeWaiters()).thenReturn(List.of());
        call(get(USERS + "/waiters"), as("ADMIN"), null).andExpect(status().isOk());
        call(get(USERS + "/waiters"), as("CASHIER"), null).andExpect(status().isOk());
        call(get(USERS + "/waiters"), as("WAITER"), null).andExpect(status().isForbidden());
        call(get(USERS + "/waiters"), as("KITCHEN"), null).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("P7 un RuntimeException con texto SQL → 500 genérico sin SQL ni nombres de clase")
    void unexpectedErrorLeaksNothing() throws Exception {
        when(userService.findAll()).thenThrow(new RuntimeException("SELECT * FROM app_user"));

        String body = call(get(USERS), as("ADMIN"), null).andExpect(status().isInternalServerError())
                .andReturn().getResponse().getContentAsString();

        assertThat(body).doesNotContain("SELECT").doesNotContain("app_user").doesNotContain("RuntimeException")
                .doesNotContain("java.").doesNotContain("co.mongui");
    }

    @Test
    @DisplayName("P7 una DataIntegrityViolationException → 409 genérico sin SQL ni nombres de clase")
    void dataIntegrityErrorLeaksNothing() throws Exception {
        when(userService.findAll()).thenThrow(new DataIntegrityViolationException(
                "could not execute statement [ERROR: duplicate key value violates unique constraint "
                        + "\"uk_app_user_username\"] [insert into app_user (username) values (?)]"));

        String body = call(get(USERS), as("ADMIN"), null).andExpect(status().isConflict())
                .andReturn().getResponse().getContentAsString();

        assertThat(body).doesNotContain("insert").doesNotContain("app_user").doesNotContain("uk_app_user")
                .doesNotContain("DataIntegrityViolationException").doesNotContain("org.springframework")
                .doesNotContain("SELECT");
    }

    @Test
    @DisplayName("P8 sin token: /auth/me, una ruta desconocida y POST /health no son públicos (401)")
    void onlyHealthAndLoginAreOpen() throws Exception {
        call(get("/api/v1/auth/me"), null, null).andExpect(status().isUnauthorized());
        call(get("/api/v1/anything"), null, null).andExpect(status().isUnauthorized());
        call(post("/api/v1/health"), null, "{}").andExpect(status().isUnauthorized());
        call(get("/api/v1/notifications/stream"), null, null).andExpect(status().isUnauthorized());
        call(get("/v3/api-docs"), null, null).andExpect(status().isUnauthorized());
        call(get("/swagger-ui.html"), null, null).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("P8 son públicos exactamente GET /health y POST /auth/login")
    void publicEndpointsAreOpen() throws Exception {
        when(jdbcTemplate.queryForObject("SELECT 1", Integer.class)).thenReturn(1);

        call(get("/api/v1/health"), null, null).andExpect(status().isOk());
        // Sin token pero con cuerpo inválido: llega al controlador (400), no se frena en seguridad (401).
        call(post("/api/v1/auth/login"), null, "{}").andExpect(status().isBadRequest());
    }
}
