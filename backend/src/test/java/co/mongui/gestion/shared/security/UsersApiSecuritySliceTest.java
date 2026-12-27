package co.mongui.gestion.shared.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.application.OrderQueryService;
import co.mongui.gestion.accounts.application.CommandService;
import co.mongui.gestion.accounts.application.ItemCancellationService;
import co.mongui.gestion.accounts.application.TableReleaseService;
import co.mongui.gestion.corrections.application.CorrectionQueries;
import co.mongui.gestion.corrections.application.CorrectionService;
import co.mongui.gestion.corrections.application.DataResetService;
import co.mongui.gestion.accounts.application.ItemStatusService;
import co.mongui.gestion.accounts.application.KitchenBoardService;
import co.mongui.gestion.notifications.application.NotificationService;
import co.mongui.gestion.notifications.application.StreamHub;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.domain.Account;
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
import co.mongui.gestion.cash.application.CashHistoryService;
import co.mongui.gestion.cash.application.CashService;
import co.mongui.gestion.payments.application.PaymentService;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.reports.application.SalesReportService;
import co.mongui.gestion.reports.application.SalesReportView;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
import co.mongui.gestion.users.infrastructure.AppUserRepository;
import co.mongui.gestion.tables.application.TableOccupancy;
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
    private co.mongui.gestion.cash.infrastructure.OpenBalanceQueries openBalanceQueries;
    @MockitoBean
    private co.mongui.gestion.payments.application.PaymentQueries paymentQueries;
    @MockitoBean
    private co.mongui.gestion.options.application.OptionCatalog optionCatalog;
    @MockitoBean
    private co.mongui.gestion.options.application.OptionGroupService optionGroupService;
    @MockitoBean
    private UserService userService;

    @MockitoBean
    private AuthService authService;

    // Cuentas y mesas ocupadas: los controladores de cuentas y de mesas los necesitan (no se prueban aquí).
    @MockitoBean
    private AccountService accountService;

    @MockitoBean
    private CommandService commandService;

    @MockitoBean
    private KitchenBoardService kitchenBoardService;

    @MockitoBean
    private ItemStatusService itemStatusService;

    @MockitoBean
    private ItemCancellationService itemCancellationService;

    @MockitoBean
    private TableReleaseService tableReleaseService;
    @MockitoBean
    private CorrectionService correctionService;
    @MockitoBean
    private CorrectionQueries correctionQueries;
    @MockitoBean
    private DataResetService dataResetService;

    @MockitoBean
    private NotificationService notificationService;

    @MockitoBean
    private StreamHub streamHub;

    @MockitoBean
    private TableOccupancy tableOccupancy;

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

    // Cobros, caja e informes: los controladores nuevos necesitan sus servicios y repositorios (se prueban aquí solo
    // la autorización por rol y que el servicio no se invoque sin permiso).
    @MockitoBean
    private OrderQueryService orderQueryService;

    @MockitoBean
    private PaymentService paymentService;

    @MockitoBean
    private co.mongui.gestion.payments.application.PaymentReceiptService paymentReceiptService;

    @MockitoBean
    private PaymentMethodRepository paymentMethodRepository;

    @MockitoBean
    private CashService cashService;

    @MockitoBean
    private CashHistoryService cashHistoryService;

    @MockitoBean
    private AppUserRepository appUserRepository;

    @MockitoBean
    private SalesReportService salesReportService;

    @MockitoBean
    private co.mongui.gestion.cashier.application.CashierActivityService cashierActivityService;

    @MockitoBean
    private co.mongui.gestion.restaurant.application.RestaurantProfileService restaurantProfileService;

    @MockitoBean
    private co.mongui.gestion.purchasing.application.SupplierService supplierService;

    @MockitoBean
    private co.mongui.gestion.purchasing.application.PurchaseService purchaseService;

    @MockitoBean
    private co.mongui.gestion.costing.application.CostingService costingService;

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

    // ---- Cuentas (E4): reglas de rol por ruta, sin base de datos

    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final String OPEN_ACCOUNT = "{\"tableId\":1}";

    private static AccountService.View aView() {
        return new AccountService.View(new Account(1L, 1L, 5L, Instant.parse("2026-12-02T18:00:00Z")), 4, "Laura", 0);
    }

    @Test
    @DisplayName("S6 cuentas: sin sesión 401; cocina 403 en todo; cajero y admin 403 al abrir y cambiar el estado; el servicio no se invoca")
    void accountsDeniedRoles() throws Exception {
        call(get(ACCOUNTS), null, null).andExpect(status().isUnauthorized());
        call(post(ACCOUNTS), null, OPEN_ACCOUNT).andExpect(status().isUnauthorized());
        call(post(ACCOUNTS + "/1/request-close"), null, null).andExpect(status().isUnauthorized());
        call(post(ACCOUNTS + "/1/reopen"), null, null).andExpect(status().isUnauthorized());

        call(get(ACCOUNTS), as("KITCHEN"), null).andExpect(status().isForbidden());
        call(get(ACCOUNTS + "/1"), as("KITCHEN"), null).andExpect(status().isForbidden());
        call(post(ACCOUNTS), as("KITCHEN"), OPEN_ACCOUNT).andExpect(status().isForbidden());
        for (String role : List.of("CASHIER", "ADMIN", "KITCHEN")) {
            call(post(ACCOUNTS), as(role), OPEN_ACCOUNT).andExpect(status().isForbidden());
            call(post(ACCOUNTS + "/1/request-close"), as(role), null).andExpect(status().isForbidden());
            call(post(ACCOUNTS + "/1/reopen"), as(role), null).andExpect(status().isForbidden());
        }
        verifyNoInteractions(accountService);
    }

    @Test
    @DisplayName("S6 cuentas: el mesero abre y cambia el estado; mesero, cajero y admin listan y consultan")
    void accountsAllowedRoles() throws Exception {
        when(accountService.open(anyLong(), anyLong())).thenReturn(aView());
        when(accountService.requestClose(anyLong(), anyLong())).thenReturn(aView());
        when(accountService.reopen(anyLong(), anyLong())).thenReturn(aView());
        when(accountService.list(any(), any())).thenReturn(List.of());
        call(post(ACCOUNTS), as("WAITER"), OPEN_ACCOUNT).andExpect(status().isCreated());
        call(post(ACCOUNTS + "/1/request-close"), as("WAITER"), null).andExpect(status().isOk());
        call(post(ACCOUNTS + "/1/reopen"), as("WAITER"), null).andExpect(status().isOk());
        for (String role : List.of("WAITER", "CASHIER", "ADMIN")) {
            call(get(ACCOUNTS), as(role), null).andExpect(status().isOk());
        }
    }

    @Test
    @DisplayName("S6 cuentas: la autorización va antes que la validación del cuerpo (403 para cajero, 400 para el mesero)")
    void accountsAuthorizationBeforeValidation() throws Exception {
        call(post(ACCOUNTS), as("CASHIER"), "{}").andExpect(status().isForbidden());
        call(post(ACCOUNTS), as("WAITER"), "{}").andExpect(status().isBadRequest());
    }

    // ---- Comandas (E5-1 a E5-3): reglas de rol, validación y cabecera, sin base de datos

    private static final String COMMANDS = ACCOUNTS + "/1/commands";
    private static final String SEND = "{\"items\":[{\"productId\":1,\"quantity\":2,\"note\":\"sin sal\"}]}";

    private static RequestPostProcessor withKey(MockHttpServletRequestBuilder request) {
        request.header("Idempotency-Key", "k-1");
        return as("WAITER");
    }

    @Test
    @DisplayName("S3 comandas: sin sesión 401; cajero, admin y cocina 403 aunque lleven clave; el servicio no se invoca")
    void commandsDeniedRoles() throws Exception {
        call(post(COMMANDS).header("Idempotency-Key", "k-1"), null, SEND).andExpect(status().isUnauthorized());
        for (String role : List.of("CASHIER", "ADMIN", "KITCHEN")) {
            call(post(COMMANDS).header("Idempotency-Key", "k-1"), as(role), SEND).andExpect(status().isForbidden());
            call(post(COMMANDS), as(role), "{}").andExpect(status().isForbidden());
        }
        verifyNoInteractions(commandService);
    }

    @Test
    @DisplayName("S3 comandas: el mesero sin Idempotency-Key recibe 400; cuerpo sin platos, cantidad 0 o sin producto, 400")
    void commandsValidation() throws Exception {
        call(post(COMMANDS), as("WAITER"), SEND).andExpect(status().isBadRequest());
        for (String bad : List.of("{}", "{\"items\":[]}", "{\"items\":[{\"productId\":1,\"quantity\":0}]}",
                "{\"items\":[{\"productId\":1,\"quantity\":-2}]}", "{\"items\":[{\"quantity\":1}]}",
                "{\"items\":[{\"productId\":1,\"quantity\":1.5}]}")) {
            MockHttpServletRequestBuilder request = post(COMMANDS);
            call(request, withKey(request), bad).andExpect(status().isBadRequest());
        }
        verifyNoInteractions(commandService);
    }

    // ---- Cocina y platos (E5-4 a E5-6): reglas de rol y validación, sin base de datos

    private static final String ITEM_STATUS = "/api/v1/items/7/status";
    private static final String TRANSITION = "{\"from\":\"PENDING\",\"to\":\"IN_PREPARATION\"}";

    @Test
    @DisplayName("S6 tablero de cocina: solo cocina y administrador; mesero y cajero 403; sin sesión 401")
    void kitchenBoardRoles() throws Exception {
        when(kitchenBoardService.board()).thenReturn(new KitchenBoardService.Board(Instant.parse("2026-12-02T18:00:00Z"), List.of()));
        call(get("/api/v1/kitchen/board"), null, null).andExpect(status().isUnauthorized());
        for (String role : List.of("WAITER", "CASHIER")) {
            call(get("/api/v1/kitchen/board"), as(role), null).andExpect(status().isForbidden());
        }
        for (String role : List.of("KITCHEN", "ADMIN")) {
            call(get("/api/v1/kitchen/board"), as(role), null).andExpect(status().isOk())
                    .andExpect(jsonPath("$.tickets").isArray());
        }
    }

    @Test
    @DisplayName("S6 cambio de estado de un plato: solo cocina y mesero; admin y cajero 403; sin sesión 401")
    void itemStatusRoles() throws Exception {
        when(itemStatusService.change(anyLong(), any(), any(), anyLong(), any()))
                .thenReturn(new ItemStatusService.Changed(7, ItemStatus.IN_PREPARATION, null));
        call(patch(ITEM_STATUS), null, TRANSITION).andExpect(status().isUnauthorized());
        for (String role : List.of("ADMIN", "CASHIER")) {
            call(patch(ITEM_STATUS), as(role), TRANSITION).andExpect(status().isForbidden());
        }
        for (String role : List.of("KITCHEN", "WAITER")) {
            call(patch(ITEM_STATUS), as(role), TRANSITION).andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("IN_PREPARATION"));
        }
    }

    @Test
    @DisplayName("S6 cambio de estado: falta from o to, o un estado desconocido → 400; la autorización va antes que la validación")
    void itemStatusValidation() throws Exception {
        for (String bad : List.of("{}", "{\"from\":\"PENDING\"}", "{\"to\":\"READY\"}",
                "{\"from\":\"PENDING\",\"to\":\"COOKED\"}")) {
            call(patch(ITEM_STATUS), as("KITCHEN"), bad).andExpect(status().isBadRequest());
        }
        call(patch(ITEM_STATUS), as("CASHIER"), "{}").andExpect(status().isForbidden());
    }

    // ---- Alertas (E6-1, E6-2, E6-4): reglas de rol de la recuperación y del canal

    @Test
    @DisplayName("S6 recuperación del mesero: solo WAITER; admin, cajero y cocina 403; sin sesión 401")
    void notificationRoles() throws Exception {
        for (var request : List.of(get("/api/v1/notifications"), get("/api/v1/waiter/ready-items"),
                post("/api/v1/notifications/7/received"))) {
            call(request, null, null).andExpect(status().isUnauthorized());
        }
        for (String role : List.of("ADMIN", "CASHIER", "KITCHEN")) {
            call(get("/api/v1/notifications"), as(role), null).andExpect(status().isForbidden());
            call(get("/api/v1/waiter/ready-items"), as(role), null).andExpect(status().isForbidden());
            call(post("/api/v1/notifications/7/received"), as(role), null).andExpect(status().isForbidden());
        }
        call(get("/api/v1/notifications"), as("WAITER"), null).andExpect(status().isOk()).andExpect(jsonPath("$").isArray());
        call(get("/api/v1/waiter/ready-items"), as("WAITER"), null).andExpect(status().isOk());
    }

    @Test
    @DisplayName("S6 GET /notifications: un estado desconocido en el filtro → 400")
    void notificationStatusFilterValidation() throws Exception {
        call(get("/api/v1/notifications?status=CREATED,BOGUS"), as("WAITER"), null).andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("S6 el canal exige sesión: sin ella 401")
    void streamRequiresSession() throws Exception {
        call(get("/api/v1/stream").accept("text/event-stream"), null, null).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("P3 el canal se abre con el rol real del usuario (la fuente de la distribución) y solo el mesero recupera lo perdido con Last-Event-ID")
    void streamOpensWithTheCallersRole() throws Exception {
        when(streamHub.subscribe(anyLong(), any(), any(), any())).thenAnswer(inv -> new SseEmitter(0L));
        when(notificationService.replayAfter(anyLong(), anyLong())).thenReturn(List.of());

        for (String role : List.of("ADMIN", "CASHIER", "WAITER", "KITCHEN")) {
            call(get("/api/v1/stream").accept("text/event-stream").header("Last-Event-ID", "5"), as(role), null)
                    .andExpect(status().isOk());
            verify(streamHub).subscribe(anyLong(), org.mockito.ArgumentMatchers.eq(co.mongui.gestion.users.domain.Role.valueOf(role)),
                    any(), any());
        }
        // la recuperación de notificaciones es solo del mesero: cocina, cajero y administrador no la reciben
        verify(notificationService, org.mockito.Mockito.times(1)).replayAfter(anyLong(), org.mockito.ArgumentMatchers.eq(5L));
    }

    // ---- Cancelación de un plato (E5-7): reglas de rol por ruta

    @Test
    @DisplayName("S14 cancelar un plato: solo el mesero y el administrador; cajero y cocina 403; sin sesión 401")
    void cancelItemRoles() throws Exception {
        when(itemCancellationService.cancel(anyLong(), anyLong(), any()))
                .thenReturn(new ItemCancellationService.Cancelled(7, ItemStatus.CANCELLED, 3));
        call(post("/api/v1/items/7/cancel"), null, null).andExpect(status().isUnauthorized());
        for (String role : List.of("CASHIER", "KITCHEN")) {
            call(post("/api/v1/items/7/cancel"), as(role), null).andExpect(status().isForbidden());
        }
        for (String role : List.of("WAITER", "ADMIN")) {
            call(post("/api/v1/items/7/cancel"), as(role), null).andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("CANCELLED")).andExpect(jsonPath("$.accountVersion").value(3));
        }
    }

    // ---- Cobros, caja e informes (E7, E8 mínimo, E9-1): matriz de roles de los endpoints implementados.

    private static final String PAYMENT = "/api/v1/accounts/1/payment";
    private static final String PAY_BODY = "{\"expectedVersion\":1,\"lines\":[{\"method\":\"CASH\",\"amount\":1000}]}";
    private static final String CASH = "/api/v1/cash-sessions";
    private static final String CONFLICT = "El servicio respondió";

    private static void assertDenied(ResultActions result, boolean anonymous) throws Exception {
        result.andExpect(anonymous ? status().isUnauthorized() : status().isForbidden());
    }

    @Test
    @DisplayName("F4 comprobante: CASHIER y ADMIN lo consultan; sin sesión 401; mesero y cocina 403 antes de llegar al servicio")
    void paymentReceiptRoles() throws Exception {
        assertDenied(call(get(PAYMENT), null, null), true);
        for (String role : List.of("WAITER", "KITCHEN")) {
            assertDenied(call(get(PAYMENT), as(role), null), false);
        }
        verifyNoInteractions(paymentReceiptService);

        BusinessException none = BusinessException.notFound("La cuenta no tiene un pago registrado.");
        when(paymentReceiptService.of(1L, 5L, false)).thenThrow(none);
        when(paymentReceiptService.of(1L, 5L, true)).thenThrow(none);
        call(get(PAYMENT), as("CASHIER"), null).andExpect(status().isNotFound());
        // la propiedad se decide con el id del token (sub=5), nunca con un dato del cliente
        call(get(PAYMENT + "?cashierId=99"), as("CASHIER"), null).andExpect(status().isNotFound());
        call(get(PAYMENT), as("ADMIN"), null).andExpect(status().isNotFound());
        verify(paymentReceiptService, org.mockito.Mockito.times(2)).of(1L, 5L, false);
        verify(paymentReceiptService).of(1L, 5L, true);
        org.mockito.Mockito.verifyNoMoreInteractions(paymentReceiptService);
    }

    @Test
    @DisplayName("Abonos: registrar y cerrar solo CASHIER; consultar CASHIER y ADMIN; mesero y cocina 403")
    void partialPaymentRoles() throws Exception {
        String payments = "/api/v1/accounts/1/payments";
        String close = "/api/v1/accounts/1/close-settled";
        for (String role : List.of("ADMIN", "WAITER", "KITCHEN")) {
            assertDenied(call(post(payments), as(role), PAY_BODY), false);
            assertDenied(call(post(close), as(role), "{\"expectedVersion\":1}"), false);
        }
        for (String role : List.of("WAITER", "KITCHEN")) {
            assertDenied(call(get(payments), as(role), null), false);
            assertDenied(call(get(payments + "/9"), as(role), null), false);
        }
        assertDenied(call(get(payments), null, null), true);
        verifyNoInteractions(paymentService, paymentQueries, paymentReceiptService);
    }

    @Test
    @DisplayName("E7 cobro: solo CASHIER llega al servicio; sin sesión 401; admin, mesero y cocina 403 aunque lleven clave y cuerpo válido")
    void paymentRoles() throws Exception {
        when(idempotencyService.execute(any(), anyLong(), any(), any(), any(), any(), any()))
                .thenThrow(BusinessException.conflict(CONFLICT));

        assertDenied(call(post(PAYMENT).header("Idempotency-Key", "k-1"), null, PAY_BODY), true);
        for (String role : List.of("ADMIN", "WAITER", "KITCHEN")) {
            assertDenied(call(post(PAYMENT).header("Idempotency-Key", "k-1"), as(role), PAY_BODY), false);
            // la capa de seguridad rechaza antes de enlazar el cuerpo y la cabecera: ni 400 por cuerpo inválido ni por
            // falta de Idempotency-Key
            assertDenied(call(post(PAYMENT).header("Idempotency-Key", "k-1"), as(role), "{}"), false);
            assertDenied(call(post(PAYMENT), as(role), PAY_BODY), false);
            assertDenied(call(post(PAYMENT), as(role), "{}"), false);
        }
        verifyNoInteractions(idempotencyService, paymentService);

        // CASHIER pasa la autorización: llega a la operación idempotente (que aquí responde 409).
        call(post(PAYMENT).header("Idempotency-Key", "k-1"), as("CASHIER"), PAY_BODY).andExpect(status().isConflict());
        // y con cuerpo inválido recibe 400, no 403: la autorización pasó y la validación corre después
        call(post(PAYMENT).header("Idempotency-Key", "k-1"), as("CASHIER"), "{}").andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("E7 medios de pago: CASHIER y ADMIN consultan; mesero y cocina 403; sin sesión 401")
    void paymentMethodsRoles() throws Exception {
        when(paymentMethodRepository.findByActiveTrueOrderBySortOrderAscCodeAsc()).thenReturn(List.of());

        assertDenied(call(get("/api/v1/payment-methods"), null, null), true);
        for (String role : List.of("WAITER", "KITCHEN")) {
            assertDenied(call(get("/api/v1/payment-methods"), as(role), null), false);
        }
        for (String role : List.of("CASHIER", "ADMIN")) {
            call(get("/api/v1/payment-methods"), as(role), null).andExpect(status().isOk());
        }
    }

    private static final String MOVEMENT_BODY = "{\"type\":\"IN\",\"amount\":1000,\"reason\":\"Base\"}";
    private static final String COUNT_BODY = "{\"counts\":[{\"denomination\":1000,\"quantity\":1}],\"observations\":\"\"}";

    private static List<MockHttpServletRequestBuilder> adminOnlyCashRequests() {
        return List.of(post(CASH), post(CASH + "/current/movements").header("Idempotency-Key", "k-1"), put(CASH + "/current/count"),
                post(CASH + "/current/close"));
    }

    private static String cashBody(int index) {
        return switch (index) {
            case 0 -> "{\"openingAmount\":100000}";
            case 1 -> MOVEMENT_BODY;
            case 2 -> COUNT_BODY;
            default -> null;
        };
    }

    @Test
    @DisplayName("7B caja: abrir, movimientos, arqueo y cierre son solo de ADMIN; cajero, mesero y cocina 403; sin sesión 401")
    void cashOperationsAreAdminOnly() throws Exception {
        var requests = adminOnlyCashRequests();
        for (int i = 0; i < requests.size(); i++) {
            assertDenied(call(requests.get(i), null, cashBody(i)), true);
            for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
                assertDenied(call(requests.get(i), as(role), cashBody(i)), false);
            }
        }
        verifyNoInteractions(cashService);
    }

    @Test
    @DisplayName("7B caja: ADMIN llega al servicio en cada operación (el servicio responde 409 y se invoca)")
    void adminReachesTheCashService() throws Exception {
        var closed = BusinessException.coded(org.springframework.http.HttpStatus.CONFLICT, "CASH_NOT_OPEN", "No hay caja abierta.");
        when(cashService.open(anyLong(), anyLong())).thenThrow(closed);
        when(cashService.addMovement(any(), anyLong(), any(), anyLong())).thenThrow(closed);
        // el movimiento pasa por la idempotencia: aquí la acción corre y el servicio responde 409
        when(idempotencyService.execute(any(), anyLong(), any(), any(), any(), any(), any())).thenAnswer(inv -> {
            ((java.util.function.Supplier<?>) inv.getArgument(6)).get();
            return null;
        });
        when(cashService.saveCount(any(), any(), any())).thenThrow(closed);
        when(cashService.close(anyLong())).thenThrow(closed);

        var requests = adminOnlyCashRequests();
        for (int i = 0; i < requests.size(); i++) {
            call(requests.get(i), as("ADMIN"), cashBody(i)).andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("CASH_NOT_OPEN"));
        }
    }

    @Test
    @DisplayName("7B caja: el estado actual lo consulta solo ADMIN (404 CASH_NOT_OPEN sin caja); cajero, mesero y cocina 403; sin sesión 401")
    void currentCashRoles() throws Exception {
        when(cashService.current()).thenReturn(java.util.Optional.empty());

        assertDenied(call(get(CASH + "/current"), null, null), true);
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            assertDenied(call(get(CASH + "/current"), as(role), null), false);
        }
        verifyNoInteractions(cashService);
        call(get(CASH + "/current"), as("ADMIN"), null).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CASH_NOT_OPEN"));
    }

    @Test
    @DisplayName("7B caja: el cajero con cuerpo inválido o sin cuerpo recibe 403 antes de validar; ADMIN sí recibe 400")
    void cashAuthorizationBeforeValidation() throws Exception {
        assertDenied(call(post(CASH), as("CASHIER"), "{}"), false);
        assertDenied(call(post(CASH), as("CASHIER"), null), false);
        assertDenied(call(post(CASH + "/current/movements"), as("CASHIER"), "{}"), false);
        assertDenied(call(put(CASH + "/current/count"), as("CASHIER"), "{}"), false);
        assertDenied(call(put(CASH + "/current/count"), as("CASHIER"), "no es json"), false);
        assertDenied(call(post(CASH + "/current/movements"), as("WAITER"), "{}"), false);
        assertDenied(call(put(CASH + "/current/count"), as("KITCHEN"), "{}"), false);
        call(post(CASH), as("ADMIN"), "{}").andExpect(status().isBadRequest());
        verifyNoInteractions(cashService);
    }

    @Test
    @DisplayName("Seguridad por URL: rutas desconocidas de caja e informes se deniegan por rol y las de otros módulos no cambian")
    void urlRulesDoNotShadowOtherModules() throws Exception {
        // comodines de los módulos nuevos: un rol no autorizado recibe 403 también en subrutas
        assertDenied(call(post(CASH + "/current/other"), as("CASHIER"), null), false);
        assertDenied(call(get("/api/v1/reports/other"), as("CASHIER"), null), false);
        // los patrones nuevos no interceptan las rutas de cuentas: sigue mandando su propia regla
        assertDenied(call(post(ACCOUNTS + "/1/request-close"), as("CASHIER"), null), false);
        assertDenied(call(post(ACCOUNTS), as("ADMIN"), OPEN_ACCOUNT), false);
        call(get(ACCOUNTS), as("ADMIN"), null).andExpect(status().isOk());
        // el cobro es del cajero aunque el mesero sea quien abre y cierra cuentas
        assertDenied(call(post(PAYMENT).header("Idempotency-Key", "k-1"), as("WAITER"), PAY_BODY), false);
    }

    @Test
    @DisplayName("E9-1 informe de ventas: solo ADMIN; cajero, mesero y cocina 403; sin sesión 401; el servicio no se invoca sin permiso")
    void salesReportRoles() throws Exception {
        assertDenied(call(get("/api/v1/reports/sales"), null, null), true);
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            assertDenied(call(get("/api/v1/reports/sales"), as(role), null), false);
            assertDenied(call(get("/api/v1/reports/sales?month=2026-12"), as(role), null), false);
        }
        verifyNoInteractions(salesReportService);

        when(salesReportService.report(any(), any(), any())).thenReturn(new SalesReportView(
                new SalesReportView.Period("2026-12", java.time.LocalDate.of(2026, 12, 1), java.time.LocalDate.of(2026, 12, 31)),
                0, 0, 0, List.of(), List.of(), new SalesReportView.Kitchen(0, 0, 0), 0, 0));
        call(get("/api/v1/reports/sales"), as("ADMIN"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.period.month").value("2026-12")).andExpect(jsonPath("$.accounts").value(0));
    }

    private static final String PROFILE = "/api/v1/restaurant-profile";
    private static final String PROFILE_BODY = "{\"name\":\"La Cava\",\"address\":\"Calle 1\"}";

    @Test
    @DisplayName("Perfil del restaurante: solo ADMIN lee el perfil completo y lo cambia; los demás 403 y sin sesión 401 antes del servicio")
    void restaurantProfileIsAdminOnly() throws Exception {
        for (var request : List.of(get(PROFILE), put(PROFILE).contentType(MediaType.APPLICATION_JSON).content(PROFILE_BODY),
                delete(PROFILE + "/logo"), put(PROFILE + "/logo"), get(PROFILE + "/other"))) {
            assertDenied(call(request, null, null), true);
        }
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            assertDenied(call(get(PROFILE), as(role), null), false);
            assertDenied(call(put(PROFILE).contentType(MediaType.APPLICATION_JSON).content(PROFILE_BODY), as(role), null), false);
            assertDenied(call(delete(PROFILE + "/logo"), as(role), null), false);
            assertDenied(mockMvc.perform(multipart(org.springframework.http.HttpMethod.PUT, PROFILE + "/logo")
                    .file(new MockMultipartFile("file", "x.png", "image/png", new byte[] { 1 })).with(as(role))), false);
        }
        verifyNoInteractions(restaurantProfileService);
    }

    @Test
    @DisplayName("Perfil del restaurante: el ADMIN lo consulta, valida y cambia; la identidad del cajero es la del token")
    void adminReadsAndUpdatesTheProfile() throws Exception {
        var profile = new co.mongui.gestion.restaurant.application.RestaurantProfileView.Profile("La Cava", "Calle 1", null, null, null,
                false, null, Instant.parse("2026-12-07T15:00:00Z"), "Administrador demo");
        when(restaurantProfileService.get()).thenReturn(profile);
        when(restaurantProfileService.update(anyLong(), any(), any(), any(), any(), any())).thenReturn(profile);
        call(get(PROFILE), as("ADMIN"), null).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("La Cava"))
                .andExpect(jsonPath("$.hasLogo").value(false));
        call(put(PROFILE).contentType(MediaType.APPLICATION_JSON).content(PROFILE_BODY), as("ADMIN"), null).andExpect(status().isOk());
        verify(restaurantProfileService).update(org.mockito.ArgumentMatchers.eq(5L), org.mockito.ArgumentMatchers.eq("La Cava"),
                org.mockito.ArgumentMatchers.eq("Calle 1"), any(), any(), any());
        // la validación corre después de autorizar
        call(put(PROFILE).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"\"}"), as("ADMIN"), null)
                .andExpect(status().isBadRequest());
        call(put(PROFILE).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"A\",\"email\":\"x\"}"), as("ADMIN"), null)
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Perfil del restaurante: la identidad y el logo los leen los cuatro roles; el cajero recibe datos de comprobante, los demás solo el nombre")
    void staffReadsOnlyTheIdentityTheyNeed() throws Exception {
        assertDenied(call(get(PROFILE + "/identity"), null, null), true);
        assertDenied(call(get(PROFILE + "/logo"), null, null), true);
        when(restaurantProfileService.identity(true)).thenReturn(new co.mongui.gestion.restaurant.application.RestaurantProfileView.Identity(
                "La Cava", "Calle 1", "300", "Gracias", true, 7L));
        when(restaurantProfileService.identity(false)).thenReturn(new co.mongui.gestion.restaurant.application.RestaurantProfileView.Identity(
                "La Cava", null, null, null, true, 7L));
        for (String role : List.of("ADMIN", "CASHIER")) {
            call(get(PROFILE + "/identity"), as(role), null).andExpect(status().isOk()).andExpect(jsonPath("$.address").value("Calle 1"))
                    .andExpect(jsonPath("$.receiptFooter").value("Gracias")).andExpect(jsonPath("$.email").doesNotExist());
        }
        for (String role : List.of("WAITER", "KITCHEN")) {
            call(get(PROFILE + "/identity"), as(role), null).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("La Cava"))
                    .andExpect(jsonPath("$.address").doesNotExist()).andExpect(jsonPath("$.phone").doesNotExist())
                    .andExpect(jsonPath("$.receiptFooter").doesNotExist()).andExpect(jsonPath("$.email").doesNotExist());
        }
    }

    @Test
    @DisplayName("Perfil del restaurante: el logo se sirve con el tipo detectado, nosniff y caché privada; sin logo 404")
    void logoIsServedToStaffWithSafeHeaders() throws Exception {
        when(restaurantProfileService.logo()).thenReturn(new co.mongui.gestion.restaurant.application.RestaurantProfileView.LogoContent(
                "image/png", new byte[] { 1, 2, 3 }, 7L));
        for (String role : List.of("ADMIN", "CASHIER", "WAITER", "KITCHEN")) {
            call(get(PROFILE + "/logo"), as(role), null).andExpect(status().isOk()).andExpect(header().string("Content-Type", "image/png"))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                    .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("private")))
                    .andExpect(header().string("ETag", "\"7\""));
        }
        when(restaurantProfileService.logo()).thenThrow(BusinessException.notFound("El restaurante no tiene logo."));
        call(get(PROFILE + "/logo"), as("CASHIER"), null).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Perfil del restaurante: subir logo es de ADMIN; más de 1 MB es 413 sin llegar al servicio; eliminar llega al servicio")
    void adminManagesTheLogo() throws Exception {
        var profile = new co.mongui.gestion.restaurant.application.RestaurantProfileView.Profile("La Cava", null, null, null, null,
                true, 7L, Instant.parse("2026-12-07T15:00:00Z"), null);
        when(restaurantProfileService.saveLogo(anyLong(), any())).thenReturn(profile);
        when(restaurantProfileService.deleteLogo(anyLong())).thenReturn(profile);
        mockMvc.perform(multipart(org.springframework.http.HttpMethod.PUT, PROFILE + "/logo")
                .file(new MockMultipartFile("file", "logo.png", "image/png", new byte[] { 1, 2, 3 })).with(as("ADMIN")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.hasLogo").value(true));
        verify(restaurantProfileService).saveLogo(org.mockito.ArgumentMatchers.eq(5L), any());
        mockMvc.perform(multipart(org.springframework.http.HttpMethod.PUT, PROFILE + "/logo")
                .file(new MockMultipartFile("file", "big.png", "image/png", new byte[1024 * 1024 + 1])).with(as("ADMIN")))
                .andExpect(status().isPayloadTooLarge());
        verify(restaurantProfileService, org.mockito.Mockito.times(1)).saveLogo(anyLong(), any());
        call(delete(PROFILE + "/logo"), as("ADMIN"), null).andExpect(status().isOk());
        verify(restaurantProfileService).deleteLogo(5L);
    }

    @Test
    @DisplayName("Mi actividad: solo CASHIER; ADMIN, mesero y cocina 403; sin sesión 401; la identidad sale del token y no de la URL")
    void cashierActivityIsCashierOnlyAndUsesTheTokenIdentity() throws Exception {
        for (String path : List.of("/api/v1/cashier/me/summary", "/api/v1/cashier/me/payments", "/api/v1/cashier/me/other")) {
            assertDenied(call(get(path), null, null), true);
            for (String role : List.of("ADMIN", "WAITER", "KITCHEN")) {
                assertDenied(call(get(path), as(role), null), false);
            }
        }
        verifyNoInteractions(cashierActivityService);

        when(cashierActivityService.summary(anyLong(), any(), any())).thenReturn(
                new co.mongui.gestion.cashier.application.CashierActivityView.Summary(null, null, 0, 0, 0, List.of()));
        when(cashierActivityService.payments(anyLong(), any(), any(), anyInt(), anyInt()))
                .thenReturn(new co.mongui.gestion.shared.api.PageResponse<>(List.of(), 0, 20, 0, 0));
        // el token del cajero es el sujeto "5"; un cashierId enviado por la URL se ignora
        call(get("/api/v1/cashier/me/summary?cashierId=99"), as("CASHIER"), null).andExpect(status().isOk());
        call(get("/api/v1/cashier/me/payments?cashierId=99&size=10"), as("CASHIER"), null).andExpect(status().isOk());
        verify(cashierActivityService).summary(org.mockito.ArgumentMatchers.eq(5L), any(), any());
        verify(cashierActivityService).payments(org.mockito.ArgumentMatchers.eq(5L), any(), any(), anyInt(), anyInt());
        org.mockito.Mockito.verifyNoMoreInteractions(cashierActivityService);
    }

    @Test
    @DisplayName("Fase 7A pedidos: solo ADMIN consulta; cajero, mesero y cocina 403 aun con parámetros inválidos; sin sesión 401")
    void ordersAreAdminOnly() throws Exception {
        assertDenied(call(get("/api/v1/orders"), null, null), true);
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            assertDenied(call(get("/api/v1/orders"), as(role), null), false);
            assertDenied(call(get("/api/v1/orders?status=NOPE&from=x"), as(role), null), false);
        }
        verifyNoInteractions(orderQueryService);

        when(orderQueryService.search(any(), any(), any(), any(), anyInt(), anyInt()))
                .thenReturn(new OrderQueryService.Result(List.of(), 0, 20, 0, 0));
        call(get("/api/v1/orders"), as("ADMIN"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.orders").isEmpty()).andExpect(jsonPath("$.totalElements").value(0));
        // la validación corre después de autorizar: un estado desconocido da 400 al administrador
        call(get("/api/v1/orders?status=NOPE"), as("ADMIN"), null).andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Fase 7A cuentas: ADMIN y CASHIER consultan; abrir, solicitar cierre, reabrir y enviar comandas siguen siendo solo del mesero")
    void accountsReadForAdminAndCashierWritesForWaiterOnly() throws Exception {
        for (String role : List.of("ADMIN", "CASHIER")) {
            call(get(ACCOUNTS), as(role), null).andExpect(status().isOk());
            assertDenied(call(post(ACCOUNTS), as(role), OPEN_ACCOUNT), false);
            assertDenied(call(post(ACCOUNTS + "/1/request-close"), as(role), null), false);
            assertDenied(call(post(ACCOUNTS + "/1/reopen"), as(role), null), false);
            assertDenied(call(post(ACCOUNTS + "/1/commands").header("Idempotency-Key", "k-1"), as(role), "{}"), false);
        }
        // el administrador no cambia estados de cocina ni entrega: PATCH /items/*/status es de cocina y mesero
        assertDenied(call(patch("/api/v1/items/1/status"), as("ADMIN"), "{\"from\":\"READY\",\"to\":\"DELIVERED\"}"), false);
    }

    @Test
    @DisplayName("7B cajero: sigue cobrando y viendo los medios de pago, y no toca la caja ni los informes")
    void cashierOnlyPaysAndSeesPaymentMethods() throws Exception {
        when(idempotencyService.execute(any(), anyLong(), any(), any(), any(), any(), any()))
                .thenThrow(BusinessException.conflict(CONFLICT));
        when(paymentMethodRepository.findByActiveTrueOrderBySortOrderAscCodeAsc()).thenReturn(List.of());

        // el cobro pasa la seguridad (409 simulado desde el servicio) y el administrador no cobra
        call(post(PAYMENT).header("Idempotency-Key", "k-1"), as("CASHIER"), PAY_BODY).andExpect(status().isConflict());
        assertDenied(call(post(PAYMENT).header("Idempotency-Key", "k-1"), as("ADMIN"), PAY_BODY), false);
        // los medios de pago los consultan ambos
        for (String role : List.of("CASHIER", "ADMIN")) {
            call(get("/api/v1/payment-methods"), as(role), null).andExpect(status().isOk());
        }
        // las cuentas por cobrar siguen siendo consultables por el cajero
        call(get(ACCOUNTS + "?status=PAYMENT_REQUESTED"), as("CASHIER"), null).andExpect(status().isOk());
        // ni caja ni informes
        assertDenied(call(get(CASH + "/current"), as("CASHIER"), null), false);
        assertDenied(call(get("/api/v1/reports/sales"), as("CASHIER"), null), false);
        verifyNoInteractions(cashService, salesReportService);
    }

    @Test
    @DisplayName("7C historial de caja: solo ADMIN lista y consulta el detalle; cajero, mesero y cocina 403 aun con parámetros inválidos; sin sesión 401")
    void cashHistoryIsAdminOnly() throws Exception {
        for (String url : List.of(CASH, CASH + "?from=2026-12-01&to=2026-12-31&page=0&size=20", CASH + "?from=x&size=999",
                CASH + "/7", CASH + "/abc", CASH + "/movements", CASH + "?status=ALL")) {
            assertDenied(call(get(url), null, null), true);
            for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
                assertDenied(call(get(url), as(role), null), false);
            }
        }
        verifyNoInteractions(cashHistoryService, cashService);

        when(cashHistoryService.search(any(), any(), any(), anyInt(), anyInt()))
                .thenReturn(new CashHistoryService.Result(List.of(), 0, 20, 0, 0));
        call(get(CASH), as("ADMIN"), null).andExpect(status().isOk()).andExpect(jsonPath("$.sessions").isEmpty())
                .andExpect(jsonPath("$.totalElements").value(0));
        // la validación corre después de autorizar: fechas ilegibles dan 400 al administrador
        call(get(CASH + "?from=x"), as("ADMIN"), null).andExpect(status().isBadRequest());
        // /current sigue siendo "la caja abierta", no un turno con id
        when(cashService.current()).thenReturn(java.util.Optional.empty());
        call(get(CASH + "/current"), as("ADMIN"), null).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CASH_NOT_OPEN"));
    }

    @Test
    @DisplayName("7C historial de caja: el detalle de un turno inexistente es 404 para ADMIN")
    void cashSessionDetailForAdmin() throws Exception {
        when(cashService.detailOf(anyLong())).thenThrow(BusinessException.notFound("No existe el turno de caja."));

        call(get(CASH + "/99"), as("ADMIN"), null).andExpect(status().isNotFound());
    }

    private static final String MOVEMENT_URL = CASH + "/current/movements";

    private org.mockito.stubbing.OngoingStubbing<IdempotencyService.Outcome> stubIdempotency() {
        return when(idempotencyService.execute(any(), anyLong(), any(), any(), any(), any(), any()));
    }

    @Test
    @DisplayName("P1 movimiento: primera solicitud con clave; la acción registra el movimiento y responde 201 con el resultado")
    void movementFirstRequestIsRegistered() throws Exception {
        when(cashService.addMovement(any(), anyLong(), any(), anyLong())).thenReturn(
                new co.mongui.gestion.cash.domain.CashMovement(1L, co.mongui.gestion.cash.domain.CashMovementType.IN, 1000,
                        "Base", 7L, java.time.Instant.parse("2026-12-06T15:00:00Z")));
        stubIdempotency().thenAnswer(inv -> {
            ((java.util.function.Supplier<?>) inv.getArgument(6)).get();
            return new IdempotencyService.Outcome(201, "{\"id\":1,\"type\":\"IN\",\"amount\":1000}", false);
        });

        call(post(MOVEMENT_URL).header("Idempotency-Key", "k-1"), as("ADMIN"), MOVEMENT_BODY).andExpect(status().isCreated())
                .andExpect(header().doesNotExist("Idempotency-Replayed")).andExpect(jsonPath("$.amount").value(1000));

        verify(idempotencyService).execute(org.mockito.ArgumentMatchers.eq("k-1"), anyLong(),
                org.mockito.ArgumentMatchers.eq("cash.movement"), org.mockito.ArgumentMatchers.eq("current"), any(),
                org.mockito.ArgumentMatchers.eq(org.springframework.http.HttpStatus.CREATED), any());
        verify(cashService).addMovement(org.mockito.ArgumentMatchers.eq(co.mongui.gestion.cash.domain.CashMovementType.IN),
                org.mockito.ArgumentMatchers.eq(1000L), org.mockito.ArgumentMatchers.eq("Base"), anyLong());
    }

    static Stream<String> tamperedCashBodies() {
        return Stream.of(
                // arqueo: cantidad negativa, texto, decimal, nula, desbordada, denominación no positiva
                "{\"counts\":[{\"denomination\":1000,\"quantity\":-1}]}",
                "{\"counts\":[{\"denomination\":1000,\"quantity\":\"abc\"}]}",
                "{\"counts\":[{\"denomination\":1000,\"quantity\":2.5}]}",
                "{\"counts\":[{\"denomination\":1000,\"quantity\":null}]}",
                "{\"counts\":[{\"denomination\":1000,\"quantity\":99999999999}]}",
                "{\"counts\":[{\"denomination\":-1000,\"quantity\":1}]}",
                "{\"counts\":null}",
                // conciliación por medio: negativo, texto, decimal, nulo, sobre el tope, código vacío
                "{\"counts\":[],\"methodReports\":[{\"methodCode\":\"NEQUI\",\"reportedAmount\":-5}]}",
                "{\"counts\":[],\"methodReports\":[{\"methodCode\":\"NEQUI\",\"reportedAmount\":\"abc\"}]}",
                "{\"counts\":[],\"methodReports\":[{\"methodCode\":\"NEQUI\",\"reportedAmount\":10.5}]}",
                "{\"counts\":[],\"methodReports\":[{\"methodCode\":\"NEQUI\",\"reportedAmount\":null}]}",
                "{\"counts\":[],\"methodReports\":[{\"methodCode\":\"NEQUI\",\"reportedAmount\":1000000000000}]}",
                "{\"counts\":[],\"methodReports\":[{\"methodCode\":\"NEQUI\",\"reportedAmount\":1e999}]}",
                "{\"counts\":[],\"methodReports\":[{\"methodCode\":\" \",\"reportedAmount\":5}]}");
    }

    @ParameterizedTest
    @MethodSource("tamperedCashBodies")
    @DisplayName("Arqueo: un cuerpo HTTP manipulado (negativo, texto, decimal, nulo, infinito o sobre el tope) es 400 y el servicio no se invoca")
    void tamperedCountIsRejectedBeforeTheService(String body) throws Exception {
        call(put(CASH + "/current/count"), as("ADMIN"), body).andExpect(status().isBadRequest());
        verifyNoInteractions(cashService);
    }

    static Stream<String> tamperedOpenBodies() {
        return Stream.of("{\"openingAmount\":-1}", "{\"openingAmount\":\"abc\"}", "{\"openingAmount\":1.5}",
                "{\"openingAmount\":null}", "{}", "{\"openingAmount\":1000000000000}", "{\"openingAmount\":1e999}");
    }

    @ParameterizedTest
    @MethodSource("tamperedOpenBodies")
    @DisplayName("Apertura: la base negativa, texto, decimal, nula, ausente, infinita o sobre el tope es 400 y el servicio no se invoca")
    void tamperedOpeningIsRejectedBeforeTheService(String body) throws Exception {
        call(post(CASH), as("ADMIN"), body).andExpect(status().isBadRequest());
        verifyNoInteractions(cashService);
    }

    static Stream<String> tamperedMovementBodies() {
        return Stream.of("{\"type\":\"IN\",\"amount\":-1,\"reason\":\"x\"}", "{\"type\":\"IN\",\"amount\":0,\"reason\":\"x\"}",
                "{\"type\":\"IN\",\"amount\":\"abc\",\"reason\":\"x\"}", "{\"type\":\"IN\",\"amount\":2.5,\"reason\":\"x\"}",
                "{\"type\":\"IN\",\"amount\":null,\"reason\":\"x\"}", "{\"type\":\"IN\",\"amount\":1e999,\"reason\":\"x\"}",
                "{\"type\":\"IN\",\"amount\":1000000000000,\"reason\":\"x\"}", "{\"type\":\"BAD\",\"amount\":5,\"reason\":\"x\"}");
    }

    @ParameterizedTest
    @MethodSource("tamperedMovementBodies")
    @DisplayName("Movimiento de caja: valor negativo, cero, texto, decimal, nulo, infinito o sobre el tope es 400 y no se registra nada")
    void tamperedMovementIsRejectedBeforeTheService(String body) throws Exception {
        call(post(MOVEMENT_URL).header("Idempotency-Key", "k-9"), as("ADMIN"), body).andExpect(status().isBadRequest());
        verifyNoInteractions(cashService, idempotencyService);
    }

    @Test
    @DisplayName("Arqueo: un cuerpo válido con conciliación llega al servicio con los medios y sus valores")
    void validCountWithMethodReportsReachesTheService() throws Exception {
        when(cashService.saveCount(any(), any(), any())).thenThrow(BusinessException.coded(
                org.springframework.http.HttpStatus.CONFLICT, "CASH_NOT_OPEN", CashService.NOT_OPEN));

        call(put(CASH + "/current/count"), as("ADMIN"),
                "{\"counts\":[{\"denomination\":1000,\"quantity\":2}],\"methodReports\":[{\"methodCode\":\"NEQUI\",\"reportedAmount\":3000}]}")
                .andExpect(status().isConflict());

        verify(cashService).saveCount(any(), any(), org.mockito.ArgumentMatchers.argThat(list ->
                list != null && list.size() == 1 && "NEQUI".equals(list.get(0).methodCode()) && list.get(0).reportedAmount() == 3000L));
    }

    @Test
    @DisplayName("P1 movimiento: misma clave y mismo contenido es una réplica: 200, Idempotency-Replayed y no se registra otro movimiento")
    void movementReplayDoesNotRegisterAgain() throws Exception {
        stubIdempotency().thenReturn(new IdempotencyService.Outcome(201, "{\"id\":1,\"amount\":1000}", true));

        call(post(MOVEMENT_URL).header("Idempotency-Key", "k-1"), as("ADMIN"), MOVEMENT_BODY).andExpect(status().isOk())
                .andExpect(header().string("Idempotency-Replayed", "true")).andExpect(jsonPath("$.id").value(1));

        verifyNoInteractions(cashService);
    }

    @Test
    @DisplayName("P1 movimiento: misma clave con contenido distinto se rechaza con 422 y no se registra nada")
    void movementKeyReusedWithOtherContent() throws Exception {
        stubIdempotency().thenThrow(new BusinessException(org.springframework.http.HttpStatus.UNPROCESSABLE_CONTENT,
                IdempotencyService.KEY_REUSED));

        call(post(MOVEMENT_URL).header("Idempotency-Key", "k-1"), as("ADMIN"),
                "{\"type\":\"OUT\",\"amount\":9000,\"reason\":\"Otro\"}").andExpect(status().isUnprocessableContent());

        verifyNoInteractions(cashService);
    }

    @Test
    @DisplayName("P1 movimiento: el mismo contenido con claves distintas son dos operaciones, cada una con su clave")
    void movementDifferentKeysAreDifferentOperations() throws Exception {
        stubIdempotency().thenReturn(new IdempotencyService.Outcome(201, "{\"id\":1}", false))
                .thenReturn(new IdempotencyService.Outcome(201, "{\"id\":2}", false));

        call(post(MOVEMENT_URL).header("Idempotency-Key", "k-1"), as("ADMIN"), MOVEMENT_BODY).andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(1));
        call(post(MOVEMENT_URL).header("Idempotency-Key", "k-2"), as("ADMIN"), MOVEMENT_BODY).andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(2));

        var keys = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(idempotencyService, org.mockito.Mockito.times(2)).execute(keys.capture(), anyLong(), any(), any(), any(), any(), any());
        org.assertj.core.api.Assertions.assertThat(keys.getAllValues()).containsExactly("k-1", "k-2");
    }

    @Test
    @DisplayName("P1 movimiento: un movimiento rechazado por las reglas de caja responde su error y no devuelve un resultado guardado")
    void movementRejectedByTheCashRules() throws Exception {
        when(cashService.addMovement(any(), anyLong(), any(), anyLong())).thenThrow(BusinessException.coded(
                org.springframework.http.HttpStatus.UNPROCESSABLE_CONTENT, "OUT_ABOVE_EXPECTED", "La salida supera el efectivo."));
        stubIdempotency().thenAnswer(inv -> {
            ((java.util.function.Supplier<?>) inv.getArgument(6)).get();
            return null;
        });

        call(post(MOVEMENT_URL).header("Idempotency-Key", "k-1"), as("ADMIN"),
                "{\"type\":\"OUT\",\"amount\":999999,\"reason\":\"Compra\"}").andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("OUT_ABOVE_EXPECTED"));
    }

    @Test
    @DisplayName("P1 movimiento: ADMIN sin Idempotency-Key recibe 400; cajero, mesero y cocina 403 con o sin clave; sin sesión 401")
    void movementKeyIsRequiredAndOnlyAdminCan() throws Exception {
        call(post(MOVEMENT_URL), as("ADMIN"), MOVEMENT_BODY).andExpect(status().isBadRequest());
        assertDenied(call(post(MOVEMENT_URL).header("Idempotency-Key", "k-1"), null, MOVEMENT_BODY), true);
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            assertDenied(call(post(MOVEMENT_URL).header("Idempotency-Key", "k-1"), as(role), MOVEMENT_BODY), false);
            assertDenied(call(post(MOVEMENT_URL), as(role), MOVEMENT_BODY), false);
        }
        verifyNoInteractions(idempotencyService, cashService);
    }

    private static final String SUPPLIERS = "/api/v1/suppliers";
    private static final String PURCHASES = "/api/v1/purchases";
    private static final String SUPPLIER_BODY = "{\"name\":\"Plaza Mayorista\",\"taxId\":\"900123456-1\",\"phone\":\"300 123 4567\"}";
    private static final String PURCHASE_BODY = "{\"supplierId\":3,\"date\":\"2026-12-07\",\"documentNumber\":\"FAC-1\","
            + "\"lines\":[{\"inventoryItemId\":10,\"quantity\":5,\"unit\":\"KG\",\"unitCost\":3000}]}";

    private List<MockHttpServletRequestBuilder> procurementRequests() {
        return List.of(get(SUPPLIERS), get(SUPPLIERS + "/3"),
                post(SUPPLIERS).contentType(MediaType.APPLICATION_JSON).content(SUPPLIER_BODY),
                put(SUPPLIERS + "/3").contentType(MediaType.APPLICATION_JSON).content(SUPPLIER_BODY),
                patch(SUPPLIERS + "/3/active").contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}"),
                get(PURCHASES), get(PURCHASES + "/9"),
                post(PURCHASES).contentType(MediaType.APPLICATION_JSON).content(PURCHASE_BODY),
                put(PURCHASES + "/9").contentType(MediaType.APPLICATION_JSON).content(PURCHASE_BODY),
                post(PURCHASES + "/9/receive"), post(PURCHASES + "/9/cancel"));
    }

    @Test
    @DisplayName("Proveedores y compras: sin sesión 401 en cada endpoint, y los servicios no se invocan")
    void procurementRequiresASession() throws Exception {
        for (var request : procurementRequests()) {
            assertDenied(call(request, null, null), true);
        }
        verifyNoInteractions(supplierService, purchaseService);
    }

    @Test
    @DisplayName("Proveedores y compras: cajero, mesero y cocina reciben 403 en cada endpoint, y los servicios no se invocan")
    void procurementIsAdminOnly() throws Exception {
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            for (var request : procurementRequests()) {
                assertDenied(call(request, as(role), null), false);
            }
        }
        verifyNoInteractions(supplierService, purchaseService);
    }

    @Test
    @DisplayName("Proveedores: el ADMIN lista con página, crea, edita y activa; valida el cuerpo; no existe DELETE")
    void adminManagesSuppliers() throws Exception {
        var supplier = new co.mongui.gestion.purchasing.domain.Supplier("Plaza Mayorista", "900123456-1", null, null, null,
                null, 5L, Instant.parse("2026-12-07T15:00:00Z"));
        org.springframework.test.util.ReflectionTestUtils.setField(supplier, "id", 3L);
        when(supplierService.list(any(), any(), anyInt(), anyInt()))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(supplier),
                        org.springframework.data.domain.PageRequest.of(1, 20), 41));
        when(supplierService.create(any(), anyLong())).thenReturn(supplier);
        when(supplierService.update(anyLong(), any(), anyLong())).thenReturn(supplier);
        when(supplierService.setActive(anyLong(), anyBoolean(), anyLong())).thenReturn(supplier);

        call(get(SUPPLIERS + "?q=plaza&active=true&page=1&size=20"), as("ADMIN"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].name").value("Plaza Mayorista"))
                .andExpect(jsonPath("$.page").value(1)).andExpect(jsonPath("$.totalElements").value(41))
                .andExpect(jsonPath("$.totalPages").value(3));
        verify(supplierService).list("plaza", true, 1, 20);
        call(post(SUPPLIERS), as("ADMIN"), SUPPLIER_BODY).andExpect(status().isCreated())
                .andExpect(jsonPath("$.taxId").value("900123456-1"));
        call(put(SUPPLIERS + "/3"), as("ADMIN"), SUPPLIER_BODY).andExpect(status().isOk());
        call(patch(SUPPLIERS + "/3/active"), as("ADMIN"), "{\"active\":false}").andExpect(status().isOk());
        verify(supplierService).setActive(3L, false, 5L); // the actor is the token's user

        call(post(SUPPLIERS), as("ADMIN"), "{\"name\":\"  \"}").andExpect(status().isBadRequest());
        call(post(SUPPLIERS), as("ADMIN"), "{\"name\":\"X\",\"email\":\"sin-arroba\"}").andExpect(status().isBadRequest());
        call(post(SUPPLIERS), as("ADMIN"), "{\"name\":\"X\",\"phone\":\"llámanos\"}").andExpect(status().isBadRequest());
        call(patch(SUPPLIERS + "/3/active"), as("ADMIN"), "{}").andExpect(status().isBadRequest());
        // a supplier with history is never deleted: there is no DELETE
        mockMvc.perform(delete(SUPPLIERS + "/3").with(as("ADMIN"))).andExpect(status().isMethodNotAllowed());
    }

    @Test
    @DisplayName("Compras: el ADMIN crea borradores válidos, recibe y cancela; el cuerpo se valida; no existe DELETE")
    void adminManagesPurchases() throws Exception {
        var purchase = new co.mongui.gestion.purchasing.domain.Purchase(3L, java.time.LocalDate.of(2026, 12, 7), "FAC-1", null,
                15000, 5L, Instant.parse("2026-12-07T15:00:00Z"));
        org.springframework.test.util.ReflectionTestUtils.setField(purchase, "id", 9L);
        var detail = new co.mongui.gestion.purchasing.application.PurchaseService.Detail(purchase, "Plaza Mayorista",
                List.of(), "Administrador demo", null, null);
        when(purchaseService.create(any(), anyLong())).thenReturn(detail);
        when(purchaseService.update(anyLong(), any(), anyLong())).thenReturn(detail);
        when(purchaseService.receive(anyLong(), anyLong())).thenReturn(detail);
        when(purchaseService.cancel(anyLong(), anyLong())).thenReturn(detail);
        when(purchaseService.get(9L)).thenReturn(detail);
        when(purchaseService.list(any(), anyInt(), anyInt())).thenReturn(new org.springframework.data.domain.PageImpl<>(
                List.of(new co.mongui.gestion.purchasing.application.PurchaseService.Summary(purchase, "Plaza Mayorista", 2)),
                org.springframework.data.domain.PageRequest.of(0, 20), 1));

        call(get(PURCHASES + "?status=DRAFT&supplierId=3&from=2026-12-01&to=2026-12-07&q=fac&page=0&size=20"), as("ADMIN"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.content[0].lineCount").value(2))
                .andExpect(jsonPath("$.content[0].status").value("DRAFT"));
        call(get(PURCHASES + "/9"), as("ADMIN"), null).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(15000));
        call(post(PURCHASES), as("ADMIN"), PURCHASE_BODY).andExpect(status().isCreated());
        call(put(PURCHASES + "/9"), as("ADMIN"), PURCHASE_BODY).andExpect(status().isOk());
        call(post(PURCHASES + "/9/receive"), as("ADMIN"), null).andExpect(status().isOk());
        verify(purchaseService).receive(9L, 5L);
        call(post(PURCHASES + "/9/cancel"), as("ADMIN"), null).andExpect(status().isOk());

        String noLines = PURCHASE_BODY.replaceAll("\"lines\":\\[.*\\]", "\"lines\":[]");
        call(post(PURCHASES), as("ADMIN"), noLines).andExpect(status().isBadRequest());
        for (String badLine : List.of("{\"inventoryItemId\":10,\"quantity\":-1,\"unit\":\"KG\",\"unitCost\":3000}",
                "{\"inventoryItemId\":10,\"quantity\":0,\"unit\":\"KG\",\"unitCost\":3000}",
                "{\"inventoryItemId\":10,\"quantity\":1,\"unit\":\"KG\",\"unitCost\":0}",
                "{\"inventoryItemId\":10,\"quantity\":1,\"unit\":\"KG\",\"unitCost\":-4}",
                "{\"inventoryItemId\":10,\"quantity\":1,\"unit\":\"KG\",\"unitCost\":100000001}",
                "{\"quantity\":1,\"unit\":\"KG\",\"unitCost\":3000}")) {
            call(post(PURCHASES), as("ADMIN"),
                    "{\"supplierId\":3,\"date\":\"2026-12-07\",\"lines\":[" + badLine + "]}").andExpect(status().isBadRequest());
        }
        call(post(PURCHASES), as("ADMIN"), "{\"date\":\"2026-12-07\",\"lines\":[]}").andExpect(status().isBadRequest());
        mockMvc.perform(delete(PURCHASES + "/9").with(as("ADMIN"))).andExpect(status().isMethodNotAllowed());
        mockMvc.perform(delete(PURCHASES + "/9/receive").with(as("ADMIN"))).andExpect(status().isMethodNotAllowed());
    }

    @Test
    @DisplayName("Compras: la segunda recepción responde 409 ALREADY_RECEIVED con su código")
    void doubleReceptionAnswers409() throws Exception {
        when(purchaseService.receive(anyLong(), anyLong())).thenThrow(co.mongui.gestion.shared.error.BusinessException.coded(
                org.springframework.http.HttpStatus.CONFLICT, "ALREADY_RECEIVED", "La compra ya fue recibida: no se registró ningún movimiento nuevo."));
        call(post(PURCHASES + "/9/receive"), as("ADMIN"), null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_RECEIVED"));
    }

    private static final String OPTION_GROUPS = "/api/v1/option-groups";

    @Test
    @DisplayName("Opciones: sin sesión 401 y cajero, mesero y cocina 403 en todos los endpoints; el servicio no se invoca")
    void optionEndpointsAreAdminOnly() throws Exception {
        List<MockHttpServletRequestBuilder> requests = List.of(get(OPTION_GROUPS), post(OPTION_GROUPS),
                put(OPTION_GROUPS + "/3"), patch(OPTION_GROUPS + "/3/active"), put(OPTION_GROUPS + "/order"),
                post(OPTION_GROUPS + "/3/choices"), put(OPTION_GROUPS + "/3/choices/order"),
                put("/api/v1/option-choices/9"), patch("/api/v1/option-choices/9/available"),
                patch("/api/v1/option-choices/9/active"));
        String body = "{\"name\":\"Sabor\",\"required\":true,\"multiple\":false,\"active\":true,\"available\":false,"
                + "\"ids\":[1],\"extraPrice\":0}";
        for (MockHttpServletRequestBuilder request : requests) {
            assertDenied(call(request, null, body), true);
        }
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            for (MockHttpServletRequestBuilder request : requests) {
                assertDenied(call(request, as(role), body), false);
            }
        }
        verifyNoInteractions(optionGroupService);
        verifyNoInteractions(optionCatalog);
    }

    @Test
    @DisplayName("Opciones: el ADMIN lista, crea y marca una opción como agotada con un toque")
    void adminManagesOptions() throws Exception {
        var choice = new co.mongui.gestion.options.application.OptionViews.ChoiceView(9L, "Manzana", 0, 0, false, true,
                null, new java.math.BigDecimal("1.000"), true);
        var group = new co.mongui.gestion.options.application.OptionViews.GroupView(3L, "Sabor", true, false, 1, 1, 0,
                true, 2L, List.of(choice));
        when(optionCatalog.adminList(false)).thenReturn(List.of(group));
        when(optionCatalog.adminGroup(3L)).thenReturn(group);
        when(optionGroupService.create(any())).thenReturn(3L);
        when(optionGroupService.setChoiceAvailable(9L, false)).thenReturn(3L);

        call(get(OPTION_GROUPS), as("ADMIN"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Sabor"))
                .andExpect(jsonPath("$[0].productCount").value(2))
                .andExpect(jsonPath("$[0].choices[0].soldOut").value(true))
                .andExpect(jsonPath("$[0].choices[0].extraPrice").value(0));
        call(post(OPTION_GROUPS), as("ADMIN"), "{\"name\":\"Sabor\",\"required\":true,\"multiple\":false}")
                .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(3));
        call(post(OPTION_GROUPS), as("ADMIN"), "{\"name\":\" \",\"required\":true,\"multiple\":false}")
                .andExpect(status().isBadRequest());
        call(patch("/api/v1/option-choices/9/available"), as("ADMIN"), "{\"available\":false}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.choices[0].available").value(false));
        call(put(OPTION_GROUPS + "/order"), as("ADMIN"), "{\"ids\":[3,4]}").andExpect(status().isNoContent());
        org.mockito.Mockito.verify(optionGroupService).reorder(List.of(3L, 4L));
    }

    @Test
    @DisplayName("Opciones: el mesero lee las opciones dentro del menú (productos), no en /option-groups")
    void waiterReadsOptionsThroughTheMenu() throws Exception {
        co.mongui.gestion.menu.domain.Product product = org.mockito.Mockito.mock(co.mongui.gestion.menu.domain.Product.class);
        co.mongui.gestion.menu.domain.Category category = org.mockito.Mockito.mock(co.mongui.gestion.menu.domain.Category.class);
        when(product.getId()).thenReturn(7L);
        when(product.getName()).thenReturn("Gaseosa personal 350ml");
        when(product.getCategory()).thenReturn(category);
        when(category.getId()).thenReturn(1L);
        when(category.getName()).thenReturn("Bebidas");
        when(product.getPrice()).thenReturn(3000L);
        when(product.getKind()).thenReturn(co.mongui.gestion.menu.domain.ProductKind.DIRECT);
        when(product.isActive()).thenReturn(true);
        when(productService.list(any(), any(), anyBoolean())).thenReturn(List.of(product));
        var choice = new co.mongui.gestion.options.application.OptionViews.ChoiceView(9L, "Manzana", 500, 0, true, false,
                null, new java.math.BigDecimal("1.000"), true);
        var group = new co.mongui.gestion.options.application.OptionViews.GroupView(3L, "Sabor", true, false, 1, 1, 0,
                true, null, List.of(choice));
        when(optionCatalog.groupsByProduct(any())).thenReturn(java.util.Map.of(7L, List.of(group)));

        call(get("/api/v1/products"), as("WAITER"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].optionGroups[0].name").value("Sabor"))
                .andExpect(jsonPath("$[0].optionGroups[0].required").value(true))
                .andExpect(jsonPath("$[0].optionGroups[0].choices[0].extraPrice").value(500))
                .andExpect(jsonPath("$[0].optionGroups[0].productCount").doesNotExist());
        call(get("/api/v1/products"), as("KITCHEN"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].optionGroups").doesNotExist())
                .andExpect(jsonPath("$[0].price").doesNotExist());
    }

    private static final String COSTING = "/api/v1/costing/products";

    @Test
    @DisplayName("Costos: sin sesión 401 y cajero, mesero y cocina 403, y el servicio no se invoca")
    void costingIsAdminOnly() throws Exception {
        for (String url : List.of(COSTING, COSTING + "/7", COSTING + "?sort=margin&direction=desc")) {
            assertDenied(call(get(url), null, null), true);
            for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
                assertDenied(call(get(url), as(role), null), false);
            }
        }
        verifyNoInteractions(costingService);
    }

    @Test
    @DisplayName("Costos: el ADMIN lista con filtros, orden y página; el detalle trae el desglose; es solo lectura")
    void adminReadsCosting() throws Exception {
        var cost = new co.mongui.gestion.costing.application.CostingService.ProductCost(7, "Arepa", "Platos", true,
                co.mongui.gestion.menu.domain.StockMode.RECIPE, 8000,
                co.mongui.gestion.costing.application.CostingService.Status.COMPLETE, new java.math.BigDecimal("950.00"),
                new java.math.BigDecimal("7050.00"), new java.math.BigDecimal("88.13"),
                List.of(new co.mongui.gestion.costing.application.CostingService.Ingredient(10, "Harina", 200, "g",
                        new java.math.BigDecimal("3.4000"), new java.math.BigDecimal("680.00"), 4L,
                        Instant.parse("2026-12-07T15:00:00Z"))));
        when(costingService.list(any(), any(), anyBoolean(), anyInt(), anyInt()))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(cost),
                        org.springframework.data.domain.PageRequest.of(1, 20), 41));
        when(costingService.get(7L)).thenReturn(cost);

        call(get(COSTING + "?q=are&status=COMPLETE&active=true&sort=marginPercent&direction=desc&page=1&size=20"), as("ADMIN"), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].name").value("Arepa"))
                .andExpect(jsonPath("$.content[0].status").value("COMPLETE"))
                .andExpect(jsonPath("$.content[0].estimated").value(true))
                .andExpect(jsonPath("$.content[0].cost").value(950.00))
                .andExpect(jsonPath("$.content[0].marginPercent").value(88.13))
                .andExpect(jsonPath("$.content[0].ingredients").doesNotExist())
                .andExpect(jsonPath("$.content[0].ingredientCount").value(1))
                .andExpect(jsonPath("$.totalElements").value(41))
                .andExpect(jsonPath("$.page").value(1));
        org.mockito.Mockito.verify(costingService).list(
                new co.mongui.gestion.costing.application.CostingService.Filter("are",
                        co.mongui.gestion.costing.application.CostingService.Status.COMPLETE, true),
                co.mongui.gestion.costing.application.CostingService.SortKey.MARGIN_PERCENT, true, 1, 20);

        call(get(COSTING + "/7"), as("ADMIN"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.ingredients[0].itemName").value("Harina"))
                .andExpect(jsonPath("$.ingredients[0].unitCost").value(3.4))
                .andExpect(jsonPath("$.ingredients[0].lineCost").value(680.00))
                .andExpect(jsonPath("$.ingredients[0].costStatus").value("COSTED"))
                .andExpect(jsonPath("$.ingredients[0].purchaseId").value(4));

        // Solo lectura: ningún verbo de escritura existe en este recurso.
        for (var write : List.of(post(COSTING), put(COSTING + "/7"), patch(COSTING + "/7"), delete(COSTING + "/7"))) {
            call(write, as("ADMIN"), null).andExpect(status().isMethodNotAllowed());
        }
        // Parámetros inválidos: 422 con mensaje, y estado desconocido: 400.
        call(get(COSTING + "?sort=precio"), as("ADMIN"), null).andExpect(status().isUnprocessableContent());
        call(get(COSTING + "?direction=up"), as("ADMIN"), null).andExpect(status().isUnprocessableContent());
        call(get(COSTING + "?status=BOGUS"), as("ADMIN"), null).andExpect(status().isBadRequest());
    }
}
