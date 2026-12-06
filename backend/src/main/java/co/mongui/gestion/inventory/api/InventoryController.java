package co.mongui.gestion.inventory.api;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.inventory.application.AvailabilityService;
import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.application.PresentationService;
import co.mongui.gestion.inventory.application.ProductLinkService;
import co.mongui.gestion.inventory.application.RecipeService;
import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.shared.api.PageResponse;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/**
 * Inventario: catálogo maestro de artículos, movimientos y vinculación de productos del menú. Solo el administrador:
 * los demás perfiles no ven ni modifican existencias.
 */
@RestController
@RequestMapping("/api/v1/inventory")
@PreAuthorize("hasRole('ADMIN')")
class InventoryController {

    static final String MOVEMENT_OPERATION = "inventory.movement";

    private final InventoryService inventory;
    private final ProductLinkService links;
    private final PresentationService presentations;
    private final RecipeService recipes;
    private final AvailabilityService availability;
    private final UnitConversion conversion;
    private final IdempotencyService idempotency;

    InventoryController(InventoryService inventory, ProductLinkService links, PresentationService presentations,
            RecipeService recipes, AvailabilityService availability, UnitConversion conversion,
            IdempotencyService idempotency) {
        this.inventory = inventory;
        this.links = links;
        this.presentations = presentations;
        this.recipes = recipes;
        this.availability = availability;
        this.conversion = conversion;
        this.idempotency = idempotency;
    }

    /** Unidades que se pueden teclear y cuánto vale cada una en la unidad base. */
    @GetMapping("/units")
    List<UnitResponse> units() {
        return conversion.units().stream().map(UnitResponse::from).toList();
    }

    @GetMapping("/items")
    List<InventoryItemResponse> items(@RequestParam(required = false) ItemType type,
            @RequestParam(required = false) Boolean active) {
        return inventory.list(type, active).stream().map(InventoryItemResponse::from).toList();
    }

    @PostMapping("/items")
    ResponseEntity<InventoryItemResponse> create(@Valid @RequestBody InventoryRequests.Item body) {
        var created = inventory.create(body.name(), body.itemType(), body.unitType(), body.unit(),
                body.minStock(), body.minStockUnit());
        return ResponseEntity.status(HttpStatus.CREATED).body(InventoryItemResponse.from(created));
    }

    @PatchMapping("/items/{id}")
    InventoryItemResponse update(@PathVariable long id, @Valid @RequestBody InventoryRequests.Item body) {
        return InventoryItemResponse.from(
                inventory.update(id, body.name(), body.itemType(), body.unitType(), body.unit(), body.minStock(),
                        body.minStockUnit()));
    }

    @PatchMapping("/items/{id}/active")
    InventoryItemResponse setActive(@PathVariable long id, @Valid @RequestBody InventoryRequests.Active body) {
        return InventoryItemResponse.from(inventory.setActive(id, body.active()));
    }

    /**
     * Registra un movimiento. Con la cabecera opcional {@code Idempotency-Key}, un reintento (doble clic, red caída)
     * devuelve la respuesta ya guardada con {@code Idempotency-Replayed: true} en vez de registrarlo otra vez.
     */
    @PostMapping("/items/{id}/movements")
    ResponseEntity<Object> move(@PathVariable long id, @Valid @RequestBody InventoryRequests.Movement body,
            @RequestHeader(value = IdempotencyService.KEY_HEADER, required = false) String key,
            @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        if (key == null) {
            return ResponseEntity.status(HttpStatus.CREATED).body(register(id, body, userId));
        }
        return idempotency.execute(key, userId, MOVEMENT_OPERATION, String.valueOf(id), body,
                HttpStatus.CREATED, () -> register(id, body, userId)).toResponse();
    }

    @GetMapping("/items/{id}/presentations")
    List<PresentationResponse> presentations(@PathVariable long id) {
        return presentations.list(id).stream().map(PresentationResponse::from).toList();
    }

    @PostMapping("/items/{id}/presentations")
    ResponseEntity<PresentationResponse> createPresentation(@PathVariable long id,
            @Valid @RequestBody InventoryRequests.Presentation body) {
        var created = presentations.create(id, body.name(), body.quantity(), body.unit());
        return ResponseEntity.status(HttpStatus.CREATED).body(PresentationResponse.from(created));
    }

    @PutMapping("/items/{id}/presentations/{pid}")
    PresentationResponse updatePresentation(@PathVariable long id, @PathVariable long pid,
            @Valid @RequestBody InventoryRequests.Presentation body) {
        return PresentationResponse.from(presentations.update(id, pid, body.name(), body.quantity(), body.unit()));
    }

    @PatchMapping("/items/{id}/presentations/{pid}/active")
    PresentationResponse setPresentationActive(@PathVariable long id, @PathVariable long pid,
            @Valid @RequestBody InventoryRequests.Active body) {
        return PresentationResponse.from(presentations.setActive(id, pid, body.active()));
    }

    /** Artículos activos agotados o bajo su mínimo, primero los agotados. */
    @GetMapping("/alerts")
    List<AlertResponse> alerts() {
        return inventory.alerts().stream().map(AlertResponse::from).toList();
    }

    @GetMapping("/recipes")
    List<RecipeResponse> recipes() {
        return recipes.list().stream().map(RecipeResponse::from).toList();
    }

    @GetMapping("/recipes/{productId}")
    RecipeResponse recipe(@PathVariable long productId) {
        return RecipeResponse.from(recipes.get(productId));
    }

    @PutMapping("/recipes/{productId}")
    RecipeResponse putRecipe(@PathVariable long productId, @Valid @RequestBody InventoryRequests.Recipe body) {
        var lines = body.lines().stream()
                .map(l -> new RecipeService.LineInput(l.inventoryItemId(), l.quantity(), l.unit())).toList();
        return RecipeResponse.from(recipes.put(productId, lines));
    }

    @DeleteMapping("/recipes/{productId}")
    ResponseEntity<Void> deleteRecipe(@PathVariable long productId) {
        recipes.delete(productId);
        return ResponseEntity.noContent().build();
    }

    /** Disponibilidad con porciones y artículo limitante, solo para el administrador. */
    @GetMapping("/availability")
    List<AvailabilityResponse> availability() {
        return availability.published().stream().map(AvailabilityResponse::from).toList();
    }

    @GetMapping("/movements")
    PageResponse<MovementResponse> history(@RequestParam(required = false) Long itemId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.of(inventory.history(itemId, from, to, page, size), MovementResponse::from);
    }

    /** Modo de inventario de todos los productos (también los no publicados), para el formulario del producto. */
    @GetMapping("/product-modes")
    List<ProductModeResponse> productModes() {
        return links.modes().stream().map(ProductModeResponse::from).toList();
    }

    @GetMapping("/product-links")
    List<ProductLinkResponse> productLinks() {
        return links.list().stream().map(ProductLinkResponse::from).toList();
    }

    @PutMapping("/product-links/{productId}")
    ProductLinkResponse link(@PathVariable long productId, @Valid @RequestBody InventoryRequests.Link body) {
        return ProductLinkResponse.from(links.link(productId, body.inventoryItemId(), body.unitsPerSale()));
    }

    @DeleteMapping("/product-links/{productId}")
    ResponseEntity<Void> unlink(@PathVariable long productId) {
        links.unlink(productId);
        return ResponseEntity.noContent().build();
    }

    private MovementResponse register(long itemId, InventoryRequests.Movement body, long userId) {
        return MovementResponse.from(inventory.move(itemId, body.toCommand(), userId));
    }
}
