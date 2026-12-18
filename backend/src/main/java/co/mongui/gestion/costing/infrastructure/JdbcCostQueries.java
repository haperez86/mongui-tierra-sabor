package co.mongui.gestion.costing.infrastructure;

import java.util.HashMap;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import co.mongui.gestion.costing.application.CostQueries;

/** Implementación PostgreSQL: una consulta de solo lectura. Aún no se validó contra una base real. */
@Repository
class JdbcCostQueries implements CostQueries {

    private final JdbcTemplate jdbc;

    JdbcCostQueries(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Map<Long, PurchaseCost> lastReceivedCosts() {
        Map<Long, PurchaseCost> costs = new HashMap<>();
        jdbc.query("""
                select distinct on (pl.inventory_item_id)
                       pl.inventory_item_id, p.id, p.received_at, pl.unit_cost, pl.quantity, pl.base_quantity
                from purchase_line pl
                join purchase p on p.id = pl.purchase_id
                where p.status = 'RECEIVED' and pl.base_quantity > 0 and pl.unit_cost > 0
                order by pl.inventory_item_id, p.received_at desc, p.id desc
                """, rs -> {
            PurchaseCost cost = new PurchaseCost(rs.getLong(1), rs.getLong(2), rs.getTimestamp(3).toInstant(),
                    rs.getLong(4), rs.getBigDecimal(5), rs.getBigDecimal(6));
            costs.put(cost.itemId(), cost);
        });
        return costs;
    }
}
