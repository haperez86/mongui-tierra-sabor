package co.mongui.gestion.purchasing.api;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.purchasing.application.SupplierService;
import co.mongui.gestion.shared.api.PageResponse;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/** Proveedores: solo el administrador. No hay DELETE: un proveedor con historial se desactiva. */
@RestController
@RequestMapping("/api/v1/suppliers")
@PreAuthorize("hasRole('ADMIN')")
class SupplierController {

    private final SupplierService service;

    SupplierController(SupplierService service) {
        this.service = service;
    }

    @GetMapping
    PageResponse<SupplierResponse> list(@RequestParam(required = false) String q,
            @RequestParam(required = false) Boolean active, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return PageResponse.of(service.list(q, active, page, size), SupplierResponse::from);
    }

    @GetMapping("/{id}")
    SupplierResponse get(@PathVariable long id) {
        return SupplierResponse.from(service.get(id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    SupplierResponse create(@Valid @RequestBody SupplierRequests.Save body, @AuthenticationPrincipal Jwt jwt) {
        return SupplierResponse.from(service.create(data(body), CurrentUser.id(jwt)));
    }

    @PutMapping("/{id}")
    SupplierResponse update(@PathVariable long id, @Valid @RequestBody SupplierRequests.Save body,
            @AuthenticationPrincipal Jwt jwt) {
        return SupplierResponse.from(service.update(id, data(body), CurrentUser.id(jwt)));
    }

    @PatchMapping("/{id}/active")
    SupplierResponse setActive(@PathVariable long id, @Valid @RequestBody SupplierRequests.Active body,
            @AuthenticationPrincipal Jwt jwt) {
        return SupplierResponse.from(service.setActive(id, body.active(), CurrentUser.id(jwt)));
    }

    private static SupplierService.Data data(SupplierRequests.Save b) {
        return new SupplierService.Data(b.name(), b.taxId(), b.contactName(), b.phone(), b.email(), b.address());
    }
}
