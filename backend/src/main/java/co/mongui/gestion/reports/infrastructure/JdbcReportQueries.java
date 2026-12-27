package co.mongui.gestion.reports.infrastructure;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import co.mongui.gestion.reports.application.ReportQueries;

/** PostgreSQL implementation: plain aggregate SQL, read-only. Not validated against a real database yet. */
@Repository
class JdbcReportQueries implements ReportQueries {

    private final JdbcTemplate jdbc;

    JdbcReportQueries(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Totals closedAccounts(Instant start, Instant end) {
        return jdbc.queryForObject("""
                select count(distinct a.id), coalesce(sum(p.total), 0)
                from account a join payment p on p.account_id = a.id and p.status = 'ACTIVE'
                where a.status = 'CLOSED' and a.closed_at >= ? and a.closed_at < ?
                """, (rs, i) -> new Totals(rs.getLong(1), rs.getLong(2)), ts(start), ts(end));
    }

    @Override
    public long collected(Instant start, Instant end) {
        return jdbc.queryForObject("""
                select coalesce(sum(total), 0) from payment
                where paid_at >= ? and paid_at < ? and status = 'ACTIVE'
                """, Long.class, ts(start), ts(end));
    }

    @Override
    public Totals writtenOff(Instant start, Instant end) {
        return jdbc.queryForObject("""
                select count(*), coalesce(sum(written_off_amount), 0) from account
                where written_off_amount is not null and closed_at >= ? and closed_at < ?
                """, (rs, i) -> new Totals(rs.getLong(1), rs.getLong(2)), ts(start), ts(end));
    }

    @Override
    public List<MethodTotal> methodTotals(Instant start, Instant end) {
        return jdbc.query("""
                select m.code, m.name, count(x.pid), coalesce(sum(x.amount), 0)
                from payment_method m
                left join (
                    select pl.method_code, pl.amount, p.id as pid
                    from payment_line pl join payment p on p.id = pl.payment_id
                    where p.paid_at >= ? and p.paid_at < ? and p.status = 'ACTIVE'
                ) x on x.method_code = m.code
                group by m.code, m.name, m.sort_order, m.active
                having m.active or count(x.pid) > 0
                order by m.sort_order, m.code
                """, (rs, i) -> new MethodTotal(rs.getString(1), rs.getString(2), rs.getLong(3), rs.getLong(4)),
                ts(start), ts(end));
    }

    @Override
    public List<ProductTotal> topProducts(Instant start, Instant end, int limit) {
        return jdbc.query("""
                select ci.product_id, max(ci.product_name), sum(ci.quantity), sum(ci.quantity * ci.unit_price)
                from command_item ci
                join account a on a.id = ci.account_id
                where a.closed_at >= ? and a.closed_at < ? and ci.status <> 'CANCELLED'
                  and (a.written_off_amount is not null
                       or a.status = 'CLOSED'
                          and exists (select 1 from payment p where p.account_id = a.id and p.status = 'ACTIVE'))
                group by ci.product_id
                order by sum(ci.quantity) desc, sum(ci.quantity * ci.unit_price) desc, ci.product_id
                limit ?
                """, (rs, i) -> new ProductTotal(rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getLong(4)),
                ts(start), ts(end), limit);
    }

    @Override
    public KitchenTimes kitchenTimes(Instant start, Instant end) {
        return jdbc.queryForObject("""
                select count(*),
                       coalesce(avg(extract(epoch from (ci.ready_at - c.sent_at))) / 60.0, 0),
                       coalesce(max(extract(epoch from (ci.ready_at - c.sent_at))) / 60.0, 0)
                from command_item ci join command c on c.id = ci.command_id
                where ci.routes_to_kitchen and ci.ready_at is not null and ci.ready_at >= ? and ci.ready_at < ?
                """, (rs, i) -> new KitchenTimes(rs.getLong(1), rs.getDouble(2), rs.getDouble(3)), ts(start), ts(end));
    }

    private static Timestamp ts(Instant instant) {
        return Timestamp.from(instant);
    }
}
