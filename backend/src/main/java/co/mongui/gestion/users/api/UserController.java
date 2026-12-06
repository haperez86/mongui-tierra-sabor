package co.mongui.gestion.users.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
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

import co.mongui.gestion.notifications.application.StreamHub;
import co.mongui.gestion.shared.security.CurrentUser;
import co.mongui.gestion.users.application.UserService;
import jakarta.validation.Valid;

/** Gestión de usuarios (solo administrador); {@code GET /users/waiters} lo usa la asignación de pedidos. */
@RestController
@RequestMapping("/api/v1/users")
class UserController {

    private final UserService userService;
    private final StreamHub streamHub;

    UserController(UserService userService, StreamHub streamHub) {
        this.streamHub = streamHub;
        this.userService = userService;
    }

    @GetMapping("/waiters")
    @PreAuthorize("hasAnyRole('ADMIN', 'CASHIER')")
    List<WaiterResponse> waiters() {
        return userService.activeWaiters().stream().map(WaiterResponse::from).toList();
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    List<UserResponse> list() {
        return userService.findAll().stream().map(UserResponse::from).toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    UserResponse create(@Valid @RequestBody UserRequests.Create body) {
        return UserResponse.from(userService.create(body.username(), body.name(), body.password(), body.role()));
    }

    @PatchMapping("/{id}/active")
    @PreAuthorize("hasRole('ADMIN')")
    UserResponse setActive(@PathVariable long id, @Valid @RequestBody UserRequests.Active body,
            @AuthenticationPrincipal Jwt jwt) {
        UserResponse response = UserResponse.from(userService.setActive(id, body.active(), CurrentUser.id(jwt)));
        if (!body.active()) {
            // La sesión se valida al abrir el canal: al desactivar, sus canales abiertos se cierran (ya confirmado el cambio).
            streamHub.disconnect(id);
        }
        return response;
    }

    @PostMapping("/{id}/password")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resetPassword(@PathVariable long id, @Valid @RequestBody UserRequests.NewPassword body) {
        userService.resetPassword(id, body.password());
    }
}
