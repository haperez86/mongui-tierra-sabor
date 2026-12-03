package co.mongui.gestion.tables.application;

import java.time.Clock;
import java.time.Instant;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/**
 * Pase de mesa: constancia firmada de que un mesero identificó una mesa (por QR o por número y PIN).
 *
 * <p>Formato: {@code MP1.<mesaId>.<usuarioId>.<expira>.<firma>}, donde {@code expira} son segundos desde la época y
 * {@code firma} es HMAC-SHA256 (base64url sin relleno) de {@code <mesaId>.<usuarioId>.<expira>} con {@code TABLE_SECRET}.
 * Vigencia: 4 horas desde la emisión. El pase queda ligado al mesero que lo obtuvo.
 *
 * <p>{@link #verify} comprueba, en este orden: formato y firma (en tiempo constante) y mesero → {@code PASS_INVALID};
 * vencimiento → {@code PASS_EXPIRED}; mesa desactivada → {@code TABLE_INACTIVE}. Regenerar el QR o el PIN no revoca
 * un pase ya emitido; desactivar la mesa sí lo deja sin efecto. Todavía no lo consume ningún pedido.
 */
@Service
public class TablePassService {

    static final String VERSION = "MP1";

    /** Pase emitido y su vencimiento. */
    public record Pass(String token, Instant expiresAt) {
    }

    private final TableSecrets secrets;
    private final TableProperties properties;
    private final DiningTableRepository tables;
    private final Clock clock;

    public TablePassService(TableSecrets secrets, TableProperties properties, DiningTableRepository tables,
            Clock clock) {
        this.secrets = secrets;
        this.properties = properties;
        this.tables = tables;
        this.clock = clock;
    }

    public Pass issue(long tableId, long userId) {
        Instant expiresAt = clock.instant().plus(properties.passTtl());
        String payload = tableId + "." + userId + "." + expiresAt.getEpochSecond();
        return new Pass(VERSION + "." + payload + "." + secrets.signPass(payload),
                Instant.ofEpochSecond(expiresAt.getEpochSecond()));
    }

    /**
     * Valida el pase para ese mesero y devuelve el id de la mesa.
     *
     * @throws BusinessException 422 {@code PASS_INVALID} o {@code PASS_EXPIRED}; 409 {@code TABLE_INACTIVE}
     */
    public long verify(String token, long userId) {
        String[] parts = token == null ? new String[0] : token.split("\\.", -1);
        if (parts.length != 5 || !VERSION.equals(parts[0])) {
            throw invalid();
        }
        long tableId;
        long tokenUser;
        long expires;
        try {
            tableId = Long.parseLong(parts[1]);
            tokenUser = Long.parseLong(parts[2]);
            expires = Long.parseLong(parts[3]);
        } catch (NumberFormatException e) {
            throw invalid();
        }
        String payload = parts[1] + "." + parts[2] + "." + parts[3];
        if (!TableSecrets.matches(secrets.signPass(payload), parts[4]) || tokenUser != userId) {
            throw invalid();
        }
        if (!clock.instant().isBefore(Instant.ofEpochSecond(expires))) {
            throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PASS_EXPIRED",
                    "El pase de mesa venció. Identifica la mesa de nuevo.");
        }
        DiningTable table = tables.findById(tableId).orElseThrow(TablePassService::invalid);
        if (!table.isActive()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "TABLE_INACTIVE", "La mesa está desactivada.");
        }
        return tableId;
    }

    private static BusinessException invalid() {
        return BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "PASS_INVALID",
                "El pase de mesa no es válido. Identifica la mesa de nuevo.");
    }
}
