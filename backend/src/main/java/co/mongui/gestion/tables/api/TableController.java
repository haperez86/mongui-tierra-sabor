package co.mongui.gestion.tables.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.shared.security.CurrentUser;
import co.mongui.gestion.tables.application.TableOccupancy;
import co.mongui.gestion.tables.application.TableResolveService;
import co.mongui.gestion.tables.application.TableService;
import co.mongui.gestion.tables.domain.DiningTable;
import jakarta.validation.Valid;

/**
 * Mesas: el administrador las gestiona y ve su acceso (QR y PIN); el mesero y el cajero listan las activas; solo el
 * mesero identifica una mesa ({@code POST /tables/resolve}).
 */
@RestController
@RequestMapping("/api/v1/tables")
class TableController {

    private final TableService tables;
    private final TableResolveService resolver;
    private final TableOccupancy occupancy;

    TableController(TableService tables, TableResolveService resolver, TableOccupancy occupancy) {
        this.tables = tables;
        this.resolver = resolver;
        this.occupancy = occupancy;
    }

    /** Las respuestas de gestión (crear, editar, activar) son del administrador: traen los datos de la cuenta. */
    private TableResponse respond(DiningTable table) {
        return TableResponse.from(table, occupancy.occupiedTables().get(table.getId()), true);
    }

    /**
     * Administrador: todas; mesero y cajero: solo las activas. Las ocupadas traen el responsable (id y nombre) y, para
     * administrador y cajero, los datos de la cuenta que necesita liberar la mesa.
     */
    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'WAITER', 'CASHIER')")
    List<TableResponse> list(Authentication authentication) {
        boolean activeOnly = !CurrentUser.hasRole(authentication, "ADMIN");
        boolean withAccount = !CurrentUser.hasRole(authentication, "WAITER");
        var occupied = occupancy.occupiedTables();
        return tables.list(activeOnly).stream()
                .map(t -> TableResponse.from(t, occupied.get(t.getId()), withAccount)).toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    TableResponse create(@Valid @RequestBody TableRequests.Create body) {
        return respond(tables.create(body.number(), body.capacity()));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    TableResponse updateCapacity(@PathVariable long id, @Valid @RequestBody TableRequests.Capacity body) {
        return respond(tables.updateCapacity(id, body.capacity()));
    }

    /** Activar o desactivar invalida el QR anterior; reactivar con el número tomado → 409 TABLE_NUMBER_TAKEN. */
    @PatchMapping("/{id}/active")
    @PreAuthorize("hasRole('ADMIN')")
    TableResponse setActive(@PathVariable long id, @Valid @RequestBody TableRequests.Active body) {
        return respond(tables.setActive(id, body.active()));
    }

    /** Hoja de QR: el acceso de todas las mesas activas, por número. */
    @GetMapping("/qr-sheet")
    @PreAuthorize("hasRole('ADMIN')")
    List<TableAccessResponse> qrSheet() {
        return tables.qrSheet().stream().map(TableAccessResponse::from).toList();
    }

    @GetMapping("/{id}/qr")
    @PreAuthorize("hasRole('ADMIN')")
    TableAccessResponse access(@PathVariable long id) {
        return TableAccessResponse.from(tables.access(id));
    }

    /** Invalida el QR anterior y libera el bloqueo del PIN; el PIN se mantiene. */
    @PostMapping("/{id}/qr/regenerate")
    @PreAuthorize("hasRole('ADMIN')")
    TableAccessResponse regenerateQr(@PathVariable long id) {
        return TableAccessResponse.from(tables.regenerateQr(id));
    }

    /** Cambia el PIN y libera su bloqueo; el QR se mantiene. */
    @PostMapping("/{id}/pin/regenerate")
    @PreAuthorize("hasRole('ADMIN')")
    TableAccessResponse regeneratePin(@PathVariable long id) {
        return TableAccessResponse.from(tables.regeneratePin(id));
    }

    /** Mesero: identifica la mesa por QR o por número y PIN y recibe el pase de mesa. */
    @PostMapping("/resolve")
    @PreAuthorize("hasRole('WAITER')")
    ResolveResponse resolve(@Valid @RequestBody TableRequests.Resolve body, @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        boolean byQr = body.qr() != null && !body.qr().isBlank();
        return ResolveResponse.from(byQr
                ? resolver.resolveByQr(body.qr(), userId)
                : resolver.resolveByPin(body.number(), body.pin(), userId));
    }
}
