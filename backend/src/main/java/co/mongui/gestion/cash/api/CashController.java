package co.mongui.gestion.cash.api;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.cash.application.CashService;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.shared.security.CurrentUser;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;
import jakarta.validation.Valid;

/**
 * Caja y arqueo: el administrador abre, registra movimientos, guarda el conteo, cierra y consulta la caja abierta. El
 * cajero no tiene acceso; solo cobra (el cobro exige una caja abierta). Sin caja abierta, la consulta responde
 * {@code 404 CASH_NOT_OPEN}.
 */
@RestController
@RequestMapping("/api/v1/cash-sessions")
class CashController {

    private final CashService cash;
    private final AppUserRepository users;

    CashController(CashService cash, AppUserRepository users) {
        this.cash = cash;
        this.users = users;
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    CashSessionResponse open(@Valid @RequestBody CashRequests.Open body, @AuthenticationPrincipal Jwt jwt) {
        return CashSessionResponse.from(cash.open(body.openingAmount(), CurrentUser.id(jwt)));
    }

    @GetMapping("/current")
    @PreAuthorize("hasRole('ADMIN')")
    CashSessionResponse current() {
        return cash.current().map(CashSessionResponse::from).orElseThrow(
                () -> BusinessException.coded(HttpStatus.NOT_FOUND, "CASH_NOT_OPEN", CashService.NOT_OPEN));
    }

    @PostMapping("/current/movements")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    CashSessionResponse.MovementResponse movement(@Valid @RequestBody CashRequests.Movement body,
            @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        var movement = cash.addMovement(body.type(), body.amount(), body.reason(), userId);
        return CashSessionResponse.MovementResponse.from(movement,
                users.findById(userId).map(AppUser::getFullName).orElse(""));
    }

    /** Guarda o reemplaza el arqueo por denominaciones del turno abierto. */
    @PutMapping("/current/count")
    @PreAuthorize("hasRole('ADMIN')")
    CashSessionResponse count(@Valid @RequestBody CashRequests.Count body) {
        var lines = body.counts().stream().map(l -> new CashService.CountLine(l.denomination(), l.quantity())).toList();
        return CashSessionResponse.from(cash.saveCount(lines, body.observations()));
    }

    /** Cierra la caja con el último conteo guardado y vigente. */
    @PostMapping("/current/close")
    @PreAuthorize("hasRole('ADMIN')")
    CashSessionResponse close(@AuthenticationPrincipal Jwt jwt) {
        return CashSessionResponse.from(cash.close(CurrentUser.id(jwt)));
    }
}
