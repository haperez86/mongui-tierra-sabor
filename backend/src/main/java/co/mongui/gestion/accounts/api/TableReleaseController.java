package co.mongui.gestion.accounts.api;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.accounts.application.TableReleaseService;
import co.mongui.gestion.shared.security.CurrentUser;
import co.mongui.gestion.users.domain.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Liberar una mesa. Administrador y cajero liberan una mesa sin pedidos; {@code force=true} (con pedidos) es solo del
 * administrador y exige un motivo. El mesero nunca libera una mesa (la cadena de filtros ya le responde 403).
 */
@RestController
@RequestMapping("/api/v1/tables")
class TableReleaseController {

    private final TableReleaseService releases;

    TableReleaseController(TableReleaseService releases) {
        this.releases = releases;
    }

    /** {@code expectedVersion} es la versión de la cuenta que la pantalla vio al abrir el diálogo. */
    record ReleaseRequest(@NotNull Long expectedVersion, boolean force, @Size(max = TableReleaseService.REASON_MAX) String reason) {
    }

    record ReleaseResponse(Long accountId, long ticketNumber, Long tableId, int tableNumber, String status, boolean forced,
            int cancelledItems, int deliveredUnpaidItems, long deliveredUnpaidTotal) {

        static ReleaseResponse from(TableReleaseService.Released r) {
            return new ReleaseResponse(r.accountId(), r.ticketNumber(), r.tableId(), r.tableNumber(), "CANCELLED",
                    r.forced(), r.cancelledItems(), r.deliveredUnpaidItems(), r.deliveredUnpaidTotal());
        }
    }

    @PostMapping("/{id}/release")
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER')")
    ReleaseResponse release(@PathVariable long id, @Valid @RequestBody ReleaseRequest body, Authentication authentication,
            @AuthenticationPrincipal Jwt jwt) {
        Role role = CurrentUser.hasRole(authentication, "ADMIN") ? Role.ADMIN : Role.CASHIER;
        return ReleaseResponse.from(releases.release(id, body.expectedVersion(), body.force(), body.reason(),
                CurrentUser.id(jwt), role));
    }
}
