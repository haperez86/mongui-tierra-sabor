package co.mongui.gestion.cashier.infrastructure;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collections;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import co.mongui.gestion.cashier.application.CashierActivityQueries;

/**
 * PostgreSQL implementation: aggregate SQL, read-only. Every statement filters by {@code payment.cashier_id}, which is
 * why no method can return another cashier's data. Not validated against a real database yet.
 */
@Repository
class JdbcCashierActivityQueries implements CashierActivityQueries {

    private final JdbcTemplate jdbc;

    JdbcCashierActivityQueries(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Totals totals(long cashierId, Instant start, Instant end) {
        return jdbc.queryForObject("""
                select count(*), coalesce(sum(total), 0) from payment
                where cashier_id = ? and paid_at >= ? and paid_at < ? and status = 'ACTIVE'
                """, (rs, i) -> new Totals(rs.getLong(1), rs.getLong(2)), cashierId, ts(start), ts(end));
    }

    @Override
    public List<MethodTotal> methodTotals(long cashierId, Instant start, Instant end) {
        return jdbc.query("""
                select m.code, m.name, count(distinct pl.payment_id), coalesce(sum(pl.amount), 0)
                from payment_line pl
                join payment p on p.id = pl.payment_id
                join payment_method m on m.code = pl.method_code
                where p.cashier_id = ? and p.paid_at >= ? and p.paid_at < ? and p.status = 'ACTIVE'
                group by m.code, m.name, m.sort_order
                order by m.sort_order, m.code
                """, (rs, i) -> new MethodTotal(rs.getString(1), rs.getString(2), rs.getLong(3), rs.getLong(4)),
                cashierId, ts(start), ts(end));
    }

    @Override
    public long countPayments(long cashierId, Instant start, Instant end) {
        Long count = jdbc.queryForObject("""
                select count(*) from payment where cashier_id = ? and paid_at >= ? and paid_at < ? and status = 'ACTIVE'
                """, Long.class, cashierId, ts(start), ts(end));
        return count == null ? 0 : count;
    }

    @Override
    public List<PaymentRow> page(long cashierId, Instant start, Instant end, int limit, long offset) {
        return jdbc.query("""
                select p.id, p.paid_at, p.total, a.id, a.ticket_number, t.number
                from payment p
                join account a on a.id = p.account_id
                join dining_table t on t.id = a.table_id
                where p.cashier_id = ? and p.paid_at >= ? and p.paid_at < ? and p.status = 'ACTIVE'
                order by p.paid_at desc, p.id desc
                limit ? offset ?
                """, (rs, i) -> new PaymentRow(rs.getLong(1), rs.getTimestamp(2).toInstant(), rs.getLong(3),
                rs.getLong(4), rs.getLong(5), rs.getInt(6)), cashierId, ts(start), ts(end), limit, offset);
    }

    @Override
    public List<LineRow> lines(List<Long> paymentIds) {
        if (paymentIds.isEmpty()) {
            return List.of();
        }
        String marks = String.join(",", Collections.nCopies(paymentIds.size(), "?"));
        return jdbc.query("""
                select pl.payment_id, pl.method_code, m.name, pl.amount, pl.reference, pl.cash_received_amount
                from payment_line pl join payment_method m on m.code = pl.method_code
                where pl.payment_id in (""" + marks + """
                ) order by pl.id
                """, (rs, i) -> new LineRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getLong(4),
                rs.getString(5), (Long) rs.getObject(6)), paymentIds.toArray());
    }

    private static Timestamp ts(Instant instant) {
        return Timestamp.from(instant);
    }
}
