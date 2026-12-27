package co.mongui.gestion.cash.infrastructure;

import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Live accounts with partial payments and a balance still pending, to warn before closing the cash register. */
@Repository
public class OpenBalanceQueries {

    public record OpenBalance(long accountId, long ticketNumber, int tableNumber, long total, long paid, long balance) {
    }

    private final JdbcTemplate jdbc;

    OpenBalanceQueries(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<OpenBalance> list() {
        return jdbc.query("""
                select x.id, x.ticket_number, x.number, x.total, x.paid from (
                    select a.id, a.ticket_number, t.number,
                           (select coalesce(sum(ci.quantity * ci.unit_price), 0) from command_item ci
                            where ci.account_id = a.id and ci.status <> 'CANCELLED') as total,
                           (select coalesce(sum(p.total), 0) from payment p
                            where p.account_id = a.id and p.status = 'ACTIVE') as paid
                    from account a join dining_table t on t.id = a.table_id
                    where a.status in ('OPEN', 'PAYMENT_REQUESTED')
                ) x
                where x.paid > 0 and x.total > x.paid
                order by x.number
                """, (rs, i) -> new OpenBalance(rs.getLong(1), rs.getLong(2), rs.getInt(3), rs.getLong(4),
                rs.getLong(5), rs.getLong(4) - rs.getLong(5)));
    }
}
