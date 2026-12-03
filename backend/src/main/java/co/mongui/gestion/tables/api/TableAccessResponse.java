package co.mongui.gestion.tables.api;

import java.time.Instant;

import co.mongui.gestion.tables.application.TableService;

/**
 * Acceso de una mesa, solo para el administrador: {@code qr} es el contenido que se codifica en el QR
 * ({@code MONGUI:MESA:<número>:<token>}) y {@code pin} el PIN de respaldo vigente.
 */
public record TableAccessResponse(Long id, int number, int capacity, boolean active, String qr, String pin,
        boolean pinLocked, Instant pinLockedUntil) {

    public static TableAccessResponse from(TableService.Access access) {
        return new TableAccessResponse(access.table().getId(), access.table().getNumber(),
                access.table().getCapacity(), access.table().isActive(), access.qrContent(), access.pin(),
                access.pinLocked(), access.pinLockedUntil());
    }
}
