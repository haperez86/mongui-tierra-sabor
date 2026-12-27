package co.mongui.gestion.corrections.application;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.shared.error.BusinessException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Lecturas del módulo Correcciones: las cuentas con platos que se pueden quitar, los cobros y las cajas que se pueden
 * anular (con la razón por la que no, si no se puede) y la consulta de auditoría. Solo lectura.
 */
@Service
@Transactional(readOnly = true)
public class CorrectionQueries {

    static final String CASH_CLOSED_REASON = CorrectionService.CASH_SESSION_CLOSED;
    static final String HAS_PAYMENTS_REASON = CorrectionService.CASH_HAS_PAYMENTS;
    static final Set<String> KINDS = Set.of("TABLE_RELEASE", "ITEM_REMOVED", "ACCOUNT_VOIDED", "CASH_SESSION_VOIDED", "DATA_RESET",
            "PARTIAL_PAYMENT_VOIDED", "BALANCE_WRITTEN_OFF");

    public record OpenItem(long itemId, int commandSequence, String productName, int quantity, long unitPrice, long subtotal,
            String status, boolean restockDefault, boolean stockDeducted) {
    }

    public record OpenAccount(long accountId, long ticketNumber, long tableId, int tableNumber, String waiterName,
            String status, long version, long total, List<OpenItem> items, long paid) {

        @com.fasterxml.jackson.annotation.JsonProperty
        public long balance() {
            return total - paid;
        }
    }

    public record PaidAccount(long accountId, long ticketNumber, int tableNumber, long total, Instant paidAt,
            List<String> methods, Long cashSessionId, String cashSessionStatus, long version, boolean voidable,
            String blockedReason) {
    }

    public record CashSessionRow(long id, String status, Instant openedAt, long openingAmount, long activePayments,
            long cashIn, long cashOut, long version, boolean voidable, String blockedReason) {
    }

    public record AuditRow(long id, String kind, String actorName, Instant at, String entityType, Long entityId,
            String reason, JsonNode before, JsonNode after) {
    }

    public record AuditPage(List<AuditRow> content, int page, int size, long totalElements) {
    }

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final ZoneId zone;

    public CorrectionQueries(JdbcTemplate jdbc, ObjectMapper json, ZoneId businessZone) {
        this.jdbc = jdbc;
        this.json = json;
        this.zone = businessZone;
    }

    /** Filtros de la auditoría; todos opcionales. {@code from} y {@code to} son días de negocio (inclusivos). */
    public record AuditFilter(String kind, LocalDate from, LocalDate to, Long actorId) {
        public static AuditFilter none() {
            return new AuditFilter(null, null, null, null);
        }
    }

    /** Inicio del día {@code from} en la zona de negocio, o {@code null} si no hay filtro. */
    static Instant rangeStart(LocalDate from, ZoneId zone) {
        return from == null ? null : from.atStartOfDay(zone).toInstant();
    }

    /** Fin exclusivo del rango: el inicio del día siguiente a {@code to}, o {@code null} si no hay filtro. */
    static Instant rangeEnd(LocalDate to, ZoneId zone) {
        return to == null ? null : to.plusDays(1).atStartOfDay(zone).toInstant();
    }

    /** Cuentas vivas con sus platos activos; {@code restockDefault} marca "Devolver al inventario" de entrada. */
    public List<OpenAccount> openAccounts() {
        List<Object[]> heads = new ArrayList<>();
        jdbc.query("""
                select a.id, a.ticket_number, a.table_id, t.number, u.full_name, a.status, a.version,
                       (select coalesce(sum(p.total), 0) from payment p
                        where p.account_id = a.id and p.status = 'ACTIVE')
                from account a
                join dining_table t on t.id = a.table_id
                join app_user u on u.id = a.waiter_id
                where a.status in ('OPEN', 'PAYMENT_REQUESTED')
                order by t.number, a.id
                """, rs -> {
            heads.add(new Object[] { rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getInt(4), rs.getString(5),
                    rs.getString(6), rs.getLong(7), rs.getLong(8) });
        });
        if (heads.isEmpty()) {
            return List.of();
        }
        List<Long> ids = heads.stream().map(h -> (Long) h[0]).toList();
        String marks = String.join(",", Collections.nCopies(ids.size(), "?"));
        Map<Long, List<OpenItem>> byAccount = new LinkedHashMap<>();
        jdbc.query("""
                select ci.account_id, ci.id, c.sequence, ci.product_name, ci.quantity, ci.unit_price, ci.status,
                       (exists (select 1 from inventory_movement m where m.command_item_id = ci.id and m.type = 'SALE')
                        and not exists (select 1 from inventory_movement r where r.command_item_id = ci.id
                                        and r.type = 'SALE_REVERSAL')) as stock_deducted
                from command_item ci join command c on c.id = ci.command_id
                where ci.status <> 'CANCELLED' and ci.account_id in (""" + marks + """
                ) order by c.sequence, ci.id
                """, rs -> {
            String status = rs.getString(7);
            boolean deducted = rs.getBoolean(8);
            long unit = rs.getLong(6);
            int quantity = rs.getInt(5);
            boolean notReady = "PENDING".equals(status) || "IN_PREPARATION".equals(status);
            byAccount.computeIfAbsent(rs.getLong(1), k -> new ArrayList<>()).add(new OpenItem(rs.getLong(2),
                    rs.getInt(3), rs.getString(4), quantity, unit, unit * quantity, status, deducted && notReady, deducted));
        }, ids.toArray());
        return heads.stream().map(h -> {
            List<OpenItem> accountItems = byAccount.getOrDefault((Long) h[0], List.of());
            return new OpenAccount((Long) h[0], (Long) h[1], (Long) h[2], (Integer) h[3], (String) h[4], (String) h[5],
                    (Long) h[6], accountItems.stream().mapToLong(OpenItem::subtotal).sum(), accountItems, (Long) h[7]);
        }).toList();
    }

    /** Cuentas cobradas (pago activo), las más recientes primero. */
    public List<PaidAccount> paidAccounts(int limit) {
        return jdbc.query("""
                select a.id, a.ticket_number, t.number, sum(p.total), max(p.paid_at), max(p.cash_session_id),
                       case when bool_or(cs.status <> 'OPEN') then 'CLOSED' else max(cs.status) end, a.version,
                       (select string_agg(distinct pl.method_code, ',' order by pl.method_code)
                        from payment_line pl join payment q on q.id = pl.payment_id
                        where q.account_id = a.id and q.status = 'ACTIVE')
                from payment p
                join account a on a.id = p.account_id
                join dining_table t on t.id = a.table_id
                left join cash_session cs on cs.id = p.cash_session_id
                where p.status = 'ACTIVE' and a.status = 'CLOSED'
                group by a.id, a.ticket_number, t.number, a.version
                order by max(p.paid_at) desc, max(p.id) desc
                limit ?
                """, (rs, i) -> {
            String sessionStatus = rs.getString(7);
            boolean blocked = sessionStatus != null && !"OPEN".equals(sessionStatus);
            String methods = rs.getString(9);
            return new PaidAccount(rs.getLong(1), rs.getLong(2), rs.getInt(3), rs.getLong(4),
                    rs.getTimestamp(5).toInstant(), methods == null ? List.of() : List.of(methods.split(",")),
                    (Long) rs.getObject(6), sessionStatus, rs.getLong(8), !blocked, blocked ? CASH_CLOSED_REASON : null);
        }, clamp(limit));
    }

    /** Turnos de caja, los más recientes primero. */
    public List<CashSessionRow> cashSessions(int limit) {
        return jdbc.query("""
                select s.id, s.status, s.opened_at, s.opening_amount, s.version,
                       (select count(*) from payment p where p.cash_session_id = s.id and p.status = 'ACTIVE'),
                       coalesce((select sum(m.amount) from cash_movement m where m.cash_session_id = s.id
                                 and m.voided_at is null and m.type = 'IN'), 0),
                       coalesce((select sum(m.amount) from cash_movement m where m.cash_session_id = s.id
                                 and m.voided_at is null and m.type = 'OUT'), 0)
                from cash_session s
                order by s.opened_at desc, s.id desc
                limit ?
                """, (rs, i) -> {
            String status = rs.getString(2);
            long payments = rs.getLong(6);
            boolean voidable = !"VOIDED".equals(status) && payments == 0;
            String blocked = "VOIDED".equals(status) ? "La caja ya está anulada." : payments > 0 ? HAS_PAYMENTS_REASON : null;
            return new CashSessionRow(rs.getLong(1), status, rs.getTimestamp(3).toInstant(), rs.getLong(4), payments,
                    rs.getLong(7), rs.getLong(8), rs.getLong(5), voidable, blocked);
        }, clamp(limit));
    }

    /**
     * Auditoría de todas las correcciones, la más reciente primero. Une {@code correction_audit} con
     * {@code table_release_audit} (liberar mesa); el id de una liberación va en negativo para que no choque con el de
     * una corrección.
     */
    public AuditPage audit(int page, int size, AuditFilter filters) {
        String kind = filters.kind();
        if (filters.from() != null && filters.to() != null && filters.from().isAfter(filters.to())) {
            throw new BusinessException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "La fecha «desde» no puede ser posterior a «hasta».");
        }
        Timestamp start = filters.from() == null ? null : Timestamp.from(rangeStart(filters.from(), zone));
        Timestamp end = filters.to() == null ? null : Timestamp.from(rangeEnd(filters.to(), zone));
        int pageSize = Math.max(1, Math.min(size, 100));
        int pageIndex = Math.max(0, page);
        String filter = kind == null || kind.isBlank() ? null : kind.trim();
        if (filter != null && !KINDS.contains(filter)) {
            throw new BusinessException(org.springframework.http.HttpStatus.BAD_REQUEST, "Tipo de corrección desconocido.");
        }
        String union = """
                select * from (
                    select ca.id as id, ca.kind as kind, u.full_name as actor, ca.created_at as at, ca.entity_type as entity_type,
                           ca.entity_id as entity_id, ca.reason as reason, ca.before_state::text as before_state,
                           ca.after_state::text as after_state, ca.actor_id as actor_id
                    from correction_audit ca join app_user u on u.id = ca.actor_id
                    union all
                    select -r.id, 'TABLE_RELEASE', u.full_name, r.released_at, 'ACCOUNT', r.account_id,
                           coalesce(r.reason, ''),
                           jsonb_build_object('ticket', r.ticket_number, 'tableId', r.table_id,
                                              'waiterId', r.previous_waiter_id)::text,
                           jsonb_build_object('accountStatus', 'CANCELLED', 'forced', r.forced,
                                              'cancelledItems', r.cancelled_items,
                                              'deliveredUnpaidItems', r.delivered_unpaid_items,
                                              'deliveredUnpaidTotal', r.delivered_unpaid_total)::text,
                           r.released_by
                    from table_release_audit r join app_user u on u.id = r.released_by
                ) x where (cast(? as text) is null or x.kind = ?)
                  and (cast(? as timestamptz) is null or x.at >= ?)
                  and (cast(? as timestamptz) is null or x.at < ?)
                  and (cast(? as bigint) is null or x.actor_id = ?)
                """;
        Long total = jdbc.queryForObject("select count(*) from (" + union + ") c", Long.class, filter, filter, start, start, end, end,
                filters.actorId(), filters.actorId());
        List<AuditRow> rows = jdbc.query(union + " order by x.at desc, x.id desc limit ? offset ?", (rs, i) -> new AuditRow(
                rs.getLong(1), rs.getString(2), rs.getString(3), rs.getTimestamp(4).toInstant(), rs.getString(5),
                (Long) rs.getObject(6), rs.getString(7), parse(rs.getString(8)), parse(rs.getString(9))),
                filter, filter, start, start, end, end, filters.actorId(), filters.actorId(), pageSize,
                (long) pageIndex * pageSize);
        return new AuditPage(rows, pageIndex, pageSize, total == null ? 0 : total);
    }

    private JsonNode parse(String text) {
        return text == null ? null : json.readTree(text);
    }

    private static int clamp(int limit) {
        return Math.max(1, Math.min(limit, 200));
    }
}
