package co.mongui.gestion.corrections.application;

import java.time.Clock;
import java.sql.Timestamp;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import tools.jackson.databind.ObjectMapper;

/**
 * Escribe una fila de {@code correction_audit} en la transacción de la corrección: si esta se revierte, la auditoría
 * también, y si se confirma, nunca queda una corrección sin rastro. Escribe con SQL porque {@code before_state} y
 * {@code after_state} son {@code jsonb}.
 */
@Component
public class CorrectionAuditWriter {

    /** Tipos de corrección auditados aquí (liberar mesa conserva su propia tabla). */
    public enum Kind {
        ITEM_REMOVED, ACCOUNT_VOIDED, CASH_SESSION_VOIDED, DATA_RESET, PARTIAL_PAYMENT_VOIDED,
        BALANCE_WRITTEN_OFF
    }

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Clock clock;

    public CorrectionAuditWriter(JdbcTemplate jdbc, ObjectMapper json, Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.clock = clock;
    }

    public void record(Kind kind, long actorId, String entityType, Long entityId, String reason,
            Map<String, Object> before, Map<String, Object> after) {
        jdbc.update("""
                insert into correction_audit (kind, actor_id, created_at, entity_type, entity_id, reason, before_state, after_state)
                values (?, ?, ?, ?, ?, ?, cast(? as jsonb), cast(? as jsonb))
                """, kind.name(), actorId, Timestamp.from(clock.instant()), entityType, entityId, reason,
                before == null ? null : json.writeValueAsString(before),
                after == null ? null : json.writeValueAsString(after));
    }
}
