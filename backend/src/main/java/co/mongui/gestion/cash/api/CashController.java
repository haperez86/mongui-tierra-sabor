package co.mongui.gestion.cash.api;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.cash.application.CashHistoryService;
import co.mongui.gestion.cash.domain.CashMovementType;
import co.mongui.gestion.cash.application.CashService;
import co.mongui.gestion.cash.infrastructure.OpenBalanceQueries;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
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

    static final String MOVEMENT_OPERATION = "cash.movement";
    /** Alcance de la clave: los movimientos siempre son de "la caja abierta". */
    private static final String MOVEMENT_SCOPE = "current";

    private final CashService cash;
    private final CashHistoryService history;
    private final AppUserRepository users;
    private final IdempotencyService idempotency;

    CashController(CashService cash, CashHistoryService history, AppUserRepository users, IdempotencyService idempotency,
            OpenBalanceQueries openBalances) {
        this.cash = cash;
        this.history = history;
        this.users = users;
        this.idempotency = idempotency;
        this.openBalances = openBalances;
    }

    private final OpenBalanceQueries openBalances;

    /** Cuentas abonadas con saldo: se avisa al cerrar la caja, sin bloquear; el saldo se cobra en otro turno. */
    @GetMapping("/current/open-balances")
    @PreAuthorize("hasRole('ADMIN')")
    List<OpenBalanceQueries.OpenBalance> openBalances() {
        return openBalances.list();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    CashSessionResponse open(@Valid @RequestBody CashRequests.Open body, @AuthenticationPrincipal Jwt jwt) {
        return CashSessionResponse.from(cash.open(body.openingAmount(), CurrentUser.id(jwt)));
    }

    /**
     * Historial: turnos abiertos entre {@code from} y {@code to} (días de negocio, inclusivos), paginado. Sin
     * {@code status}, solo los cerrados.
     */
    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    CashHistoryResponse history(@RequestParam(defaultValue = "CLOSED") CashHistoryService.StatusFilter status,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "" + CashHistoryService.DEFAULT_PAGE_SIZE) int size) {
        return CashHistoryResponse.from(history.search(status, from, to, page, size));
    }

    /** Movimientos de efectivo de todos los turnos (no anulados), filtrables por tipo, turno y días de negocio. */
    @GetMapping("/movements")
    @PreAuthorize("hasRole('ADMIN')")
    CashMovementHistoryResponse movements(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) CashMovementType type, @RequestParam(required = false) Long sessionId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "" + CashHistoryService.DEFAULT_PAGE_SIZE) int size) {
        return CashMovementHistoryResponse.from(history.movements(from, to, type, sessionId, page, size));
    }

    /** Un turno cerrado o abierto con sus movimientos y su conteo por denominación. */
    @GetMapping("/{id:\\d+}")
    @PreAuthorize("hasRole('ADMIN')")
    CashSessionResponse detail(@PathVariable long id) {
        return CashSessionResponse.from(cash.detailOf(id));
    }

    @GetMapping("/current")
    @PreAuthorize("hasRole('ADMIN')")
    CashSessionResponse current() {
        return cash.current().map(CashSessionResponse::from).orElseThrow(
                () -> BusinessException.coded(HttpStatus.NOT_FOUND, "CASH_NOT_OPEN", CashService.NOT_OPEN));
    }

    /**
     * Registra un ingreso o egreso. {@code Idempotency-Key} es obligatoria, como en el cobro: un reintento con la misma
     * clave y el mismo cuerpo no registra otro movimiento y devuelve {@code 200} con el resultado original y
     * {@code Idempotency-Replayed: true}; con otro cuerpo, 422. Claves distintas con el mismo contenido son dos
     * movimientos legítimos. Si el movimiento se rechaza, la clave no se consume.
     */
    @PostMapping("/current/movements")
    @PreAuthorize("hasRole('ADMIN')")
    ResponseEntity<Object> movement(@RequestHeader(IdempotencyService.KEY_HEADER) String key,
            @Valid @RequestBody CashRequests.Movement body, @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        IdempotencyService.Outcome outcome = idempotency.execute(key, userId, MOVEMENT_OPERATION, MOVEMENT_SCOPE, body,
                HttpStatus.CREATED, () -> CashSessionResponse.MovementResponse.from(
                        cash.addMovement(body.type(), body.amount(), body.reason(), userId),
                        users.findById(userId).map(AppUser::getFullName).orElse("")));
        if (!outcome.replayed()) {
            return outcome.toResponse();
        }
        // La réplica responde 200 (no 201): no se registró nada otra vez.
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
                .header(IdempotencyService.REPLAYED_HEADER, "true").body(outcome.body());
    }

    /** Guarda o reemplaza el arqueo por denominaciones del turno abierto. */
    @PutMapping("/current/count")
    @PreAuthorize("hasRole('ADMIN')")
    CashSessionResponse count(@Valid @RequestBody CashRequests.Count body) {
        var lines = body.counts().stream().map(l -> new CashService.CountLine(l.denomination(), l.quantity())).toList();
        var reports = body.methodReports() == null ? null
                : body.methodReports().stream().map(r -> new CashService.MethodReportLine(r.methodCode(), r.reportedAmount())).toList();
        return CashSessionResponse.from(cash.saveCount(lines, body.observations(), reports));
    }

    /** Cierra la caja con el último conteo guardado y vigente. */
    @PostMapping("/current/close")
    @PreAuthorize("hasRole('ADMIN')")
    CashSessionResponse close(@AuthenticationPrincipal Jwt jwt) {
        return CashSessionResponse.from(cash.close(CurrentUser.id(jwt)));
    }
}
