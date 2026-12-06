package co.mongui.gestion.accounts.api;

import com.fasterxml.jackson.annotation.JsonInclude;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.accounts.application.ItemCancellationService;
import co.mongui.gestion.accounts.application.ItemStatusService;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.shared.security.CurrentUser;
import co.mongui.gestion.users.domain.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/** Platos: cocina avanza su preparación y el mesero responsable los marca entregados. */
@RestController
@RequestMapping("/api/v1/items")
class ItemController {

    /** Solicitud condicional: solo se aplica si el plato sigue en {@code from}. */
    record Transition(@NotNull ItemStatus from, @NotNull ItemStatus to) {
    }

    /** Plato con su estado nuevo; {@code notification} solo cuando pasó a {@code READY} y se avisó al mesero. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record ItemStatusResponse(Long id, String status, NotificationResponse notification) {
    }

    record NotificationResponse(Long id, String status, Long eventSeq, String recipient) {
    }

    /** Plato cancelado y la versión de la cuenta tras la cancelación (cambia lo cobrable). */
    record CancelResponse(Long id, String status, long accountVersion) {
    }

    private final ItemStatusService items;
    private final ItemCancellationService cancellations;

    ItemController(ItemStatusService items, ItemCancellationService cancellations) {
        this.items = items;
        this.cancellations = cancellations;
    }

    /**
     * Cancela un plato. El mesero responsable solo lo hace en {@code PENDING} ({@code 409 REQUIRES_APPROVAL} si ya
     * salió de ahí); el administrador, directo en {@code PENDING}, {@code IN_PREPARATION} o {@code READY}. Sin motivo
     * obligatorio ni flujo de aprobación (DP-04).
     */
    @PostMapping("/{id}/cancel")
    @PreAuthorize("hasAnyRole('WAITER', 'ADMIN')")
    CancelResponse cancel(@PathVariable long id, Authentication authentication, @AuthenticationPrincipal Jwt jwt) {
        Role role = CurrentUser.hasRole(authentication, "ADMIN") ? Role.ADMIN : Role.WAITER;
        var cancelled = cancellations.cancel(id, CurrentUser.id(jwt), role);
        return new CancelResponse(cancelled.id(), cancelled.status().name(), cancelled.accountVersion());
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("hasAnyRole('KITCHEN', 'WAITER')")
    ItemStatusResponse changeStatus(@PathVariable long id, @Valid @RequestBody Transition body,
            Authentication authentication, @AuthenticationPrincipal Jwt jwt) {
        Role role = CurrentUser.hasRole(authentication, "KITCHEN") ? Role.KITCHEN : Role.WAITER;
        var changed = items.change(id, body.from(), body.to(), CurrentUser.id(jwt), role);
        var n = changed.notification();
        return new ItemStatusResponse(changed.id(), changed.status().name(),
                n == null ? null : new NotificationResponse(n.id(), n.status(), n.eventSeq(), n.recipient()));
    }
}
