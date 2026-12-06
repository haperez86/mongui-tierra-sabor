package co.mongui.gestion.notifications.api;

import java.time.Instant;
import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.notifications.application.NotificationService;
import co.mongui.gestion.shared.security.CurrentUser;

/** Vistas derivadas del estado de los platos para el mesero. */
@RestController
@RequestMapping("/api/v1/waiter")
class WaiterController {

    /** Plato listo sin entregar. Los de venta directa no tienen notificación (DP-02): esos campos van vacíos. */
    record ReadyItemResponse(Long itemId, Long commandId, Long accountId, int table, String product, int quantity,
            String note, Instant readyAt, Long notificationId, String notificationStatus) {
    }

    private final NotificationService notifications;

    WaiterController(NotificationService notifications) {
        this.notifications = notifications;
    }

    /** Pestaña "Listos": se calcula del estado de los platos, así funciona aunque el canal SSE no esté disponible. */
    @GetMapping("/ready-items")
    @PreAuthorize("hasRole('WAITER')")
    List<ReadyItemResponse> readyItems(@AuthenticationPrincipal Jwt jwt) {
        return notifications.readyItems(CurrentUser.id(jwt)).stream()
                .map(r -> new ReadyItemResponse(r.itemId(), r.commandId(), r.accountId(), r.table(), r.product(),
                        r.quantity(), r.note(), r.readyAt(), r.notificationId(),
                        r.notificationStatus() == null ? null : r.notificationStatus().name()))
                .toList();
    }
}
