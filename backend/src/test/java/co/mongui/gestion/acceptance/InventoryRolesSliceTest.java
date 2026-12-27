package co.mongui.gestion.acceptance;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.ImportSelector;
import org.springframework.core.type.AnnotationMetadata;
import org.springframework.data.domain.PageImpl;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.application.CommandService;
import co.mongui.gestion.accounts.application.ItemCancellationService;
import co.mongui.gestion.accounts.application.TableReleaseService;
import co.mongui.gestion.corrections.application.CorrectionQueries;
import co.mongui.gestion.corrections.application.CorrectionService;
import co.mongui.gestion.corrections.application.DataResetService;
import co.mongui.gestion.accounts.application.ItemStatusService;
import co.mongui.gestion.accounts.application.KitchenBoardService;
import co.mongui.gestion.accounts.application.OrderQueryService;
import co.mongui.gestion.auth.application.ActiveUserAuthenticationConverter;
import co.mongui.gestion.auth.application.AuthService;
import co.mongui.gestion.cash.application.CashHistoryService;
import co.mongui.gestion.cash.application.CashService;
import co.mongui.gestion.inventory.application.AvailabilityService;
import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.application.PresentationService;
import co.mongui.gestion.inventory.application.ProductLinkService;
import co.mongui.gestion.inventory.application.RecipeService;
import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.menu.application.CategoryService;
import co.mongui.gestion.menu.application.ProductService;
import co.mongui.gestion.notifications.application.NotificationService;
import co.mongui.gestion.notifications.application.StreamHub;
import co.mongui.gestion.payments.application.PaymentService;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.reports.application.SalesReportService;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
import co.mongui.gestion.tables.application.TableOccupancy;
import co.mongui.gestion.tables.application.TableResolveService;
import co.mongui.gestion.tables.application.TableService;
import co.mongui.gestion.users.application.UserService;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Brecha de aceptación: la regla "el inventario (existencias, historial y trazabilidad de compras) es solo del
 * ADMIN" solo se probaba con la base de datos real ({@code InventoryIntegrationTest.permissions}, omitida sin
 * {@code DB_TEST_URL}). Aquí se prueba sin base de datos, con el {@code SecurityConfig} real y servicios simulados,
 * al estilo de {@code UsersApiSecuritySliceTest}. Incluye la disponibilidad del menú, abierta al personal.
 */
@WebMvcTest
@Import({ InventoryRolesSliceTest.RealSecurity.class })
class InventoryRolesSliceTest {

    /** SecurityConfig y ProblemSecurityHandlers no son públicas: se importan por nombre. */
    static class RealSecurity implements ImportSelector {
        @Override
        public String[] selectImports(AnnotationMetadata importingClassMetadata) {
            return new String[] { "co.mongui.gestion.shared.security.SecurityConfig",
                    "co.mongui.gestion.shared.security.ProblemSecurityHandlers" };
        }
    }

    private static final String INVENTORY = "/api/v1/inventory";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private co.mongui.gestion.cash.infrastructure.OpenBalanceQueries openBalanceQueries;
    @MockitoBean
    private co.mongui.gestion.payments.application.PaymentQueries paymentQueries;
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

    // El slice carga todos los controladores: sus dependencias se simulan (no se prueban aquí).
    @MockitoBean
    private co.mongui.gestion.options.application.OptionCatalog optionCatalog;
    @MockitoBean
    private co.mongui.gestion.options.application.OptionGroupService optionGroupService;
    @MockitoBean
    private UserService userService;
    @MockitoBean
    private AuthService authService;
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
    @MockitoBean
    private CategoryService categoryService;
    @MockitoBean
    private ProductService productService;
    @MockitoBean
    private TableService tableService;
    @MockitoBean
    private TableResolveService tableResolveService;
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

    @Test
    @DisplayName("Aceptación 7/11: el inventario y su historial son solo del ADMIN; cajero, mesero y cocina 403, sin sesión 401, y ningún servicio se invoca")
    void inventoryIsAdminOnly() throws Exception {
        List<MockHttpServletRequestBuilder> requests = List.of(get(INVENTORY + "/items"),
                get(INVENTORY + "/movements?itemId=1"), get(INVENTORY + "/alerts"), get(INVENTORY + "/availability"),
                get(INVENTORY + "/recipes"), get(INVENTORY + "/product-links"),
                post(INVENTORY + "/items/1/movements"));
        for (MockHttpServletRequestBuilder request : requests) {
            call(request, null, "{}").andExpect(status().isUnauthorized());
        }
        for (String role : List.of("CASHIER", "WAITER", "KITCHEN")) {
            for (MockHttpServletRequestBuilder request : requests) {
                call(request, as(role), "{}").andExpect(status().isForbidden());
            }
        }
        verifyNoInteractions(inventoryService, recipeService, productLinkService, availabilityService);
    }

    @Test
    @DisplayName("Aceptación 11: el ADMIN consulta el historial de un artículo y la consulta llega al servicio con sus filtros")
    void adminReadsTheMovementHistory() throws Exception {
        when(inventoryService.history(any(), any(), any(), org.mockito.ArgumentMatchers.anyInt(),
                org.mockito.ArgumentMatchers.anyInt())).thenReturn(new PageImpl<>(List.of()));

        call(get(INVENTORY + "/movements?itemId=1&page=0&size=20"), as("ADMIN"), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isEmpty());
        verify(inventoryService).history(1L, null, null, 0, 20);
    }

    @Test
    @DisplayName("Aceptación 7: la disponibilidad del menú la leen los cuatro roles del personal (el mesero la necesita para pedir); sin sesión 401")
    void menuAvailabilityIsOpenToStaff() throws Exception {
        for (String role : List.of("ADMIN", "CASHIER", "WAITER", "KITCHEN")) {
            call(get("/api/v1/menu/availability"), as(role), null).andExpect(status().isOk());
        }
        call(get("/api/v1/menu/availability"), null, null).andExpect(status().isUnauthorized());
    }
}
