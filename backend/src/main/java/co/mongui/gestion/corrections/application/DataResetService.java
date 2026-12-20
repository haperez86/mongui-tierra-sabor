package co.mongui.gestion.corrections.application;

import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import co.mongui.gestion.accounts.application.RealtimeEvents;
import co.mongui.gestion.corrections.application.CorrectionAuditWriter.Kind;
import co.mongui.gestion.shared.error.BusinessException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Reinicia los datos operativos ("poner en cero"). Es lo único que borra filas. Orden: confirmación escrita y motivo,
 * sin cuentas abiertas, respaldo verificado (fuera de la transacción: si falla, no se toca nada) y luego, en una sola
 * transacción, la función {@code reset_operational_data} (que vuelve a comprobar las cuentas abiertas con la tabla
 * bloqueada y valida que la existencia de cada insumo cuadre con sus movimientos) y la auditoría. Si algo falla, todo
 * se revierte.
 */
@Service
public class DataResetService {

    public static final String CONFIRMATION = "REINICIAR";
    public static final String CONFIRMATION_MISMATCH = "Escribe REINICIAR para confirmar.";
    public static final String OPEN_ACCOUNTS = "Hay cuentas abiertas. Ciérralas o libera las mesas antes de reiniciar.";
    public static final String INVENTORY_MISMATCH = "El inventario no cuadra con sus movimientos: no se borró nada.";

    /** Resultado: el respaldo generado y cuánto se borró de cada tabla. */
    public record Reset(String backupFile, Map<String, Object> deleted) {
    }

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final DatabaseBackup backup;
    private final CorrectionAuditWriter audit;
    private final RealtimeEvents realtime;
    private final ObjectMapper json;

    public DataResetService(JdbcTemplate jdbc, TransactionTemplate tx, DatabaseBackup backup, CorrectionAuditWriter audit,
            RealtimeEvents realtime, ObjectMapper json) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.backup = backup;
        this.audit = audit;
        this.realtime = realtime;
        this.json = json;
    }

    public Reset reset(String confirmation, String rawReason, long adminId) {
        if (!CONFIRMATION.equals(confirmation)) {
            throw BusinessException.coded(HttpStatus.BAD_REQUEST, "CONFIRMATION_MISMATCH", CONFIRMATION_MISMATCH);
        }
        String reason = CorrectionService.reason(rawReason);
        if (openAccounts() > 0) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "OPEN_ACCOUNTS_EXIST", OPEN_ACCOUNTS);
        }
        // Sin respaldo no hay reinicio: si pg_dump falla, esta llamada lanza y la base queda intacta.
        Path file = backup.backup();
        return tx.execute(status -> {
            JsonNode counts;
            try {
                counts = json.readTree(jdbc.queryForObject("select reset_operational_data(?)::text", String.class, adminId));
            } catch (DataAccessException e) {
                throw translate(e);
            }
            Map<String, Object> deleted = new LinkedHashMap<>();
            counts.properties().forEach(entry -> deleted.put(entry.getKey(), entry.getValue().asLong()));
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("backupFile", file.getFileName().toString());
            after.put("deleted", deleted);
            audit.record(Kind.DATA_RESET, adminId, "DATABASE", null, reason, Map.of("scope", "operational data"), after);
            realtime.dataReset();
            return new Reset(file.getFileName().toString(), deleted);
        });
    }

    private long openAccounts() {
        Long n = jdbc.queryForObject("select count(*) from account where status in ('OPEN', 'PAYMENT_REQUESTED')", Long.class);
        return n == null ? 0 : n;
    }

    private static BusinessException translate(DataAccessException e) {
        String text = String.valueOf(e.getMostSpecificCause().getMessage());
        if (text.contains("OPEN_ACCOUNTS_EXIST")) {
            return BusinessException.coded(HttpStatus.CONFLICT, "OPEN_ACCOUNTS_EXIST", OPEN_ACCOUNTS);
        }
        if (text.contains("INVENTORY_MISMATCH")) {
            return BusinessException.coded(HttpStatus.CONFLICT, "INVENTORY_MISMATCH", INVENTORY_MISMATCH);
        }
        throw e;
    }
}
