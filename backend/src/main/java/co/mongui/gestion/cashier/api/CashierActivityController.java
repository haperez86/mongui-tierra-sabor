package co.mongui.gestion.cashier.api;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.cashier.application.CashierActivityService;
import co.mongui.gestion.cashier.application.CashierActivityView;
import co.mongui.gestion.shared.api.PageResponse;
import co.mongui.gestion.shared.security.CurrentUser;

/**
 * "Mi actividad": the authenticated cashier's own payments. CASHIER only. The identity is the token's subject; there is
 * deliberately no {@code cashierId} parameter, so a manipulated URL cannot reach another cashier's data.
 */
@RestController
@RequestMapping("/api/v1/cashier/me")
class CashierActivityController {

    private final CashierActivityService service;

    CashierActivityController(CashierActivityService service) {
        this.service = service;
    }

    @GetMapping("/summary")
    @PreAuthorize("hasRole('CASHIER')")
    CashierActivityView.Summary summary(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @AuthenticationPrincipal Jwt jwt) {
        return service.summary(CurrentUser.id(jwt), from, to);
    }

    @GetMapping("/payments")
    @PreAuthorize("hasRole('CASHIER')")
    PageResponse<CashierActivityView.PaymentItem> payments(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size,
            @AuthenticationPrincipal Jwt jwt) {
        return service.payments(CurrentUser.id(jwt), from, to, page, size);
    }
}
