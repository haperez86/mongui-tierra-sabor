package co.mongui.gestion.menu.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.menu.application.CategoryService;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/**
 * Categorías: lectura para todos los perfiles (los no administradores solo ven las activas); escritura solo ADMIN.
 */
@RestController
@RequestMapping("/api/v1/categories")
class CategoryController {

    private final CategoryService categories;

    CategoryController(CategoryService categories) {
        this.categories = categories;
    }

    /** El filtro {@code active} solo lo respeta el administrador; los demás siempre reciben las activas. */
    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER', 'WAITER', 'KITCHEN')")
    List<CategoryResponse> list(@RequestParam(required = false) Boolean active, Authentication authentication) {
        Boolean filter = CurrentUser.hasRole(authentication, "ADMIN") ? active : Boolean.TRUE;
        return categories.list(filter).stream().map(CategoryResponse::from).toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    CategoryResponse create(@Valid @RequestBody CategoryRequests.Save body) {
        return CategoryResponse.from(categories.create(body.name(), body.description()));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    CategoryResponse update(@PathVariable long id, @Valid @RequestBody CategoryRequests.Save body) {
        return CategoryResponse.from(categories.update(id, body.name(), body.description()));
    }

    @PatchMapping("/{id}/active")
    @PreAuthorize("hasRole('ADMIN')")
    CategoryResponse setActive(@PathVariable long id, @Valid @RequestBody CategoryRequests.Active body) {
        return CategoryResponse.from(categories.setActive(id, body.active()));
    }

    /** Devuelve todas las categorías en su nuevo orden. */
    @PostMapping("/{id}/move")
    @PreAuthorize("hasRole('ADMIN')")
    List<CategoryResponse> move(@PathVariable long id, @Valid @RequestBody CategoryRequests.Move body) {
        return categories.move(id, body.direction()).stream().map(CategoryResponse::from).toList();
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long id) {
        categories.delete(id);
    }
}
