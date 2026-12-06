package co.mongui.gestion.menu.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.menu.application.ProductService;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/**
 * Productos: lectura para todos los perfiles; escritura solo ADMIN. Los no administradores solo ven productos
 * activos de categorías activas, y la cocina recibe {@link KitchenProductResponse}, que no tiene precio.
 */
@RestController
@RequestMapping("/api/v1/products")
class ProductController {

    private final ProductService products;

    ProductController(ProductService products) {
        this.products = products;
    }

    /** {@code active} solo lo respeta el administrador; el resto recibe siempre lo visible de la carta. */
    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER', 'WAITER', 'KITCHEN')")
    List<ProductView> list(@RequestParam(required = false) Boolean active,
            @RequestParam(required = false) Long categoryId, Authentication authentication) {
        boolean admin = CurrentUser.hasRole(authentication, "ADMIN");
        List<Product> found = products.list(admin ? active : null, categoryId, !admin);
        return found.stream().map(p -> view(p, authentication)).toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    ProductResponse create(@Valid @RequestBody ProductRequests.Save body) {
        return ProductResponse.from(products.create(body.name(), body.description(), body.categoryId(),
                body.price(), body.kind()));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    ProductResponse update(@PathVariable long id, @Valid @RequestBody ProductRequests.Save body) {
        return ProductResponse.from(products.update(id, body.name(), body.description(), body.categoryId(),
                body.price(), body.kind()));
    }

    /** Retira de la carta ({@code false}) o la vuelve a poner ({@code true}). */
    @PatchMapping("/{id}/active")
    @PreAuthorize("hasRole('ADMIN')")
    ProductResponse setActive(@PathVariable long id, @Valid @RequestBody ProductRequests.Active body) {
        return ProductResponse.from(products.setActive(id, body.active()));
    }

    private static ProductView view(Product product, Authentication authentication) {
        return CurrentUser.hasRole(authentication, "KITCHEN")
                ? KitchenProductResponse.from(product)
                : ProductResponse.from(product);
    }
}
