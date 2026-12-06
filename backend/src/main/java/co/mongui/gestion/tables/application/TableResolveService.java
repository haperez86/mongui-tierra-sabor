package co.mongui.gestion.tables.application;

import java.util.List;
import java.util.Optional;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/**
 * Identifica una mesa por su QR o por número y PIN (lo usa el mesero) y le entrega el pase de mesa. Las respuestas no
 * permiten enumerar PINs: un número inexistente y un PIN equivocado dan el mismo {@code PIN_INVALID}, sin contador de
 * intentos; una mesa desactivada responde {@code TABLE_INACTIVE} sin comparar el PIN.
 *
 * <p>Esta clase no es transaccional a propósito: el contador de fallos lo confirma {@link TablePinGuard} en su propia
 * transacción antes de que aquí se lance el error.
 */
@Service
public class TableResolveService {

    public static final String QR_INVALID = "El código QR no es válido o ya no está vigente.";
    public static final String PIN_INVALID = "La mesa o el PIN no son correctos.";
    public static final String PIN_LOCKED = "Demasiados intentos. Espera unos minutos o pide al administrador regenerar el QR.";
    public static final String TABLE_INACTIVE = "La mesa está desactivada.";

    /** Mesa identificada y su pase. */
    public record Resolved(DiningTable table, TablePassService.Pass pass) {
    }

    private final DiningTableRepository tables;
    private final TableSecrets secrets;
    private final TablePinGuard pinGuard;
    private final TablePassService passes;

    public TableResolveService(DiningTableRepository tables, TableSecrets secrets, TablePinGuard pinGuard,
            TablePassService passes) {
        this.tables = tables;
        this.secrets = secrets;
        this.pinGuard = pinGuard;
        this.passes = passes;
    }

    /**
     * Por el contenido del QR. Solo sirve el token vigente de la versión actual de la mesa; uno anterior (QR
     * regenerado, mesa desactivada o reactivada) da 404 {@code QR_INVALID}.
     */
    public Resolved resolveByQr(String qr, long userId) {
        Optional<QrFormat.Parsed> parsed = QrFormat.parse(qr);
        if (parsed.isEmpty()) {
            throw qrInvalid();
        }
        List<DiningTable> candidates = tables.findByNumber(parsed.get().number());
        DiningTable match = null;
        for (DiningTable candidate : candidates) {
            String expected = secrets.qrToken(candidate.getId(), candidate.getQrVersion());
            if (TableSecrets.matches(expected, parsed.get().token())) {
                match = candidate;
            }
        }
        if (match == null) {
            throw qrInvalid();
        }
        if (!match.isActive()) {
            throw inactive();
        }
        return new Resolved(match, passes.issue(match.getId(), userId));
    }

    /** Por número y PIN, con límite de 5 intentos y bloqueo de 15 minutos por mesa. */
    public Resolved resolveByPin(int number, String pin, long userId) {
        TablePinGuard.Outcome outcome = pinGuard.attempt(number, pin);
        return switch (outcome.result()) {
            case OK -> new Resolved(outcome.table(), passes.issue(outcome.table().getId(), userId));
            case INVALID -> throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PIN_INVALID",
                    PIN_INVALID);
            case LOCKED -> throw BusinessException.coded(HttpStatus.TOO_MANY_REQUESTS, "PIN_LOCKED", PIN_LOCKED);
            case INACTIVE -> throw inactive();
        };
    }

    private static BusinessException qrInvalid() {
        return BusinessException.coded(HttpStatus.NOT_FOUND, "QR_INVALID", QR_INVALID);
    }

    private static BusinessException inactive() {
        return BusinessException.coded(HttpStatus.CONFLICT, "TABLE_INACTIVE", TABLE_INACTIVE);
    }
}
