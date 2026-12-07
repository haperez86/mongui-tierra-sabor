package co.mongui.gestion.purchasing.api;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.purchasing.application.PurchaseService;
import co.mongui.gestion.purchasing.domain.PurchaseStatus;
import co.mongui.gestion.shared.api.PageResponse;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/** Compras: solo el administrador. No hay DELETE: un borrador se cancela y una compra recibida no se toca. */
@RestController
@RequestMapping("/api/v1/purchases")
@PreAuthorize("hasRole('ADMIN')")
class PurchaseController {

    private final PurchaseService service;

    PurchaseController(PurchaseService service) {
        this.service = service;
    }

    @GetMapping
    PageResponse<PurchaseSummaryResponse> list(@RequestParam(required = false) String q,
            @RequestParam(required = false) PurchaseStatus status, @RequestParam(required = false) Long supplierId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.of(service.list(new PurchaseService.Filter(q, status, supplierId, from, to), page, size),
                PurchaseSummaryResponse::from);
    }

    @GetMapping("/{id}")
    PurchaseResponse get(@PathVariable long id) {
        return PurchaseResponse.from(service.get(id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    PurchaseResponse create(@Valid @RequestBody PurchaseRequests.Save body, @AuthenticationPrincipal Jwt jwt) {
        return PurchaseResponse.from(service.create(command(body), CurrentUser.id(jwt)));
    }

    @PutMapping("/{id}")
    PurchaseResponse update(@PathVariable long id, @Valid @RequestBody PurchaseRequests.Save body,
            @AuthenticationPrincipal Jwt jwt) {
        return PurchaseResponse.from(service.update(id, command(body), CurrentUser.id(jwt)));
    }

    /** Recibe la compra completa. Un reintento responde 409 ALREADY_RECEIVED y no registra nada. */
    @PostMapping("/{id}/receive")
    PurchaseResponse receive(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return PurchaseResponse.from(service.receive(id, CurrentUser.id(jwt)));
    }

    @PostMapping("/{id}/cancel")
    PurchaseResponse cancel(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return PurchaseResponse.from(service.cancel(id, CurrentUser.id(jwt)));
    }

    private static PurchaseService.Command command(PurchaseRequests.Save b) {
        return new PurchaseService.Command(b.supplierId(), b.date(), b.documentNumber(), b.notes(),
                b.lines().stream().map(l -> new PurchaseService.LineCommand(l.inventoryItemId(), l.quantity(),
                        l.unit(), l.presentationId(), l.unitCost())).toList());
    }
}
