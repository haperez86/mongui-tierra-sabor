package co.mongui.gestion.notifications.api;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.notifications.application.NotificationService;
import co.mongui.gestion.notifications.domain.NotificationStatus;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.shared.security.CurrentUser;

/** Recuperación del mesero: sus notificaciones pendientes y la confirmación de recepción. */
@RestController
@RequestMapping("/api/v1/notifications")
@PreAuthorize("hasRole('WAITER')")
class NotificationController {

    private final NotificationService notifications;

    NotificationController(NotificationService notifications) {
        this.notifications = notifications;
    }

    /** {@code status} admite varios valores separados por coma; por omisión {@code CREATED,RECEIVED}. */
    @GetMapping
    List<NotificationResponse> list(@RequestParam(required = false) String status, @AuthenticationPrincipal Jwt jwt) {
        return notifications.pending(CurrentUser.id(jwt), parse(status)).stream().map(NotificationResponse::from)
                .toList();
    }

    @PostMapping("/{id}/received")
    NotificationResponse received(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return NotificationResponse.from(notifications.markReceived(id, CurrentUser.id(jwt)));
    }

    private static Set<NotificationStatus> parse(String status) {
        if (status == null || status.isBlank()) {
            return Set.of();
        }
        Set<NotificationStatus> parsed = EnumSet.noneOf(NotificationStatus.class);
        for (String part : Arrays.stream(status.split(",")).map(String::trim).toList()) {
            try {
                parsed.add(NotificationStatus.valueOf(part));
            } catch (IllegalArgumentException e) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "Estado de notificación desconocido: " + part);
            }
        }
        return parsed;
    }
}
