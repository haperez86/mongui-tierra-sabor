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

import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.application.ProductLinkService;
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
    private final IdempotencyService idempotency;

    InventoryController(InventoryService inventory, ProductLinkService links, IdempotencyService idempotency) {
        this.inventory = inventory;
        this.links = links;
        this.idempotency = idempotency;
    }

    @GetMapping("/items")
    List<InventoryItemResponse> items(@RequestParam(required = false) ItemType type,
            @RequestParam(required = false) Boolean active) {
        return inventory.list(type, active).stream().map(InventoryItemResponse::from).toList();
    }

    @PostMapping("/items")
    ResponseEntity<InventoryItemResponse> create(@Valid @RequestBody InventoryRequests.Item body) {
        var created = inventory.create(body.name(), body.itemType(), body.unitType(), body.unit());
        return ResponseEntity.status(HttpStatus.CREATED).body(InventoryItemResponse.from(created));
    }

    @PatchMapping("/items/{id}")
    InventoryItemResponse update(@PathVariable long id, @Valid @RequestBody InventoryRequests.Item body) {
        return InventoryItemResponse.from(
                inventory.update(id, body.name(), body.itemType(), body.unitType(), body.unit()));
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

    @GetMapping("/movements")
    PageResponse<MovementResponse> history(@RequestParam(required = false) Long itemId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.of(inventory.history(itemId, from, to, page, size), MovementResponse::from);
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
        return MovementResponse.from(inventory.move(itemId, body.type(), body.quantity(), body.reason(), userId));
    }
}
