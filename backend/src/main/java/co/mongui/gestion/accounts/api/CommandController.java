package co.mongui.gestion.accounts.api;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.accounts.application.CommandService;
import co.mongui.gestion.shared.idempotency.IdempotencyService;
import co.mongui.gestion.shared.security.CurrentUser;
import jakarta.validation.Valid;

/** Comandas: el mesero responsable envía platos a su cuenta abierta. */
@RestController
@RequestMapping("/api/v1/accounts/{id}/commands")
class CommandController {

    static final String OPERATION = "account.command";

    private final CommandService commands;
    private final IdempotencyService idempotency;

    CommandController(CommandService commands, IdempotencyService idempotency) {
        this.commands = commands;
        this.idempotency = idempotency;
    }

    /**
     * Envía una comanda. {@code Idempotency-Key} es obligatoria: un reintento con la misma clave y el mismo cuerpo
     * (doble clic, red caída) no crea otra comanda y devuelve {@code 200} con la respuesta original y
     * {@code Idempotency-Replayed: true}. Con otro cuerpo, 422. Si la comanda se rechaza, la clave no se consume.
     */
    @PostMapping
    @PreAuthorize("hasRole('WAITER')")
    ResponseEntity<Object> send(@PathVariable long id,
            @RequestHeader(IdempotencyService.KEY_HEADER) String key,
            @Valid @RequestBody CommandRequests.Send body, @AuthenticationPrincipal Jwt jwt) {
        long userId = CurrentUser.id(jwt);
        var lines = body.items().stream()
                .map(l -> new CommandService.Line(l.productId(), l.quantity(), l.note(), l.optionIds())).toList();
        IdempotencyService.Outcome outcome = idempotency.execute(key, userId, OPERATION, String.valueOf(id), body,
                HttpStatus.CREATED, () -> CommandResponse.from(commands.send(id, userId, key, lines)));
        if (!outcome.replayed()) {
            return outcome.toResponse();
        }
        // La réplica responde 200 (no 201): no se creó nada (docs/06 §4 y FA-09).
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
                .header(IdempotencyService.REPLAYED_HEADER, "true").body(outcome.body());
    }
}
