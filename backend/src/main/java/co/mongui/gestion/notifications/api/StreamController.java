package co.mongui.gestion.notifications.api;

import java.util.List;

import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import co.mongui.gestion.notifications.application.NotificationService;
import co.mongui.gestion.notifications.application.StreamHub;
import co.mongui.gestion.shared.security.CurrentUser;
import co.mongui.gestion.users.domain.Role;

/** Canal {@code text/event-stream} de cualquier usuario autenticado; lo que recibe depende de su rol. */
@RestController
@RequestMapping("/api/v1/stream")
class StreamController {

    private final StreamHub hub;
    private final NotificationService notifications;

    StreamController(StreamHub hub, NotificationService notifications) {
        this.hub = hub;
        this.notifications = notifications;
    }

    /**
     * Abre el canal. Con {@code Last-Event-ID} (lo envía el cliente al reconectar) un mesero recibe primero lo que no
     * vio: notificaciones posteriores a ese número, sin atender y de platos no cancelados.
     */
    @GetMapping(produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    SseEmitter open(@RequestHeader(value = "Last-Event-ID", required = false) String lastEventId,
            Authentication authentication, @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        Role role = roleOf(authentication);
        List<StreamHub.Event> replay = List.of();
        if (role == Role.WAITER && lastEventId != null) {
            try {
                replay = notifications.replayAfter(userId, Long.parseLong(lastEventId.trim()));
            } catch (NumberFormatException ignored) {
                // Un id que no es numérico no se puede reenviar: el cliente se pone al día con GET /notifications.
            }
        }
        return hub.subscribe(userId, role, jwt.getExpiresAt(), replay);
    }

    private static Role roleOf(Authentication authentication) {
        for (Role role : Role.values()) {
            if (CurrentUser.hasRole(authentication, role.name())) {
                return role;
            }
        }
        throw new IllegalStateException("Usuario autenticado sin rol");
    }
}
