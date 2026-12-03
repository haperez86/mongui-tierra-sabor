package co.mongui.gestion.tables.api;

import java.time.Instant;

import co.mongui.gestion.tables.application.TableResolveService;

/** Mesa identificada y su pase de mesa (vigente 4 horas, ligado al mesero que lo pidió). */
public record ResolveResponse(TableResponse table, Pass pass) {

    public record Pass(String token, Instant expiresAt) {
    }

    public static ResolveResponse from(TableResolveService.Resolved resolved) {
        return new ResolveResponse(TableResponse.from(resolved.table()),
                new Pass(resolved.pass().token(), resolved.pass().expiresAt()));
    }
}
