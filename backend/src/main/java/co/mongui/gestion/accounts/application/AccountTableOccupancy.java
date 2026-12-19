package co.mongui.gestion.accounts.application;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.OccupiedRow;
import co.mongui.gestion.tables.application.TableOccupancy;

/** Mesas ocupadas según las cuentas vivas (ni cobradas ni canceladas). */
@Component
class AccountTableOccupancy implements TableOccupancy {

    private final AccountRepository accounts;
    private final CommandItemRepository items;

    AccountTableOccupancy(AccountRepository accounts, CommandItemRepository items) {
        this.accounts = accounts;
        this.items = items;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, Occupation> occupiedTables() {
        List<OccupiedRow> rows = accounts.findOccupied();
        Set<Long> withOrders = rows.isEmpty() ? Set.of()
                : new HashSet<>(items.accountIdsWithOrders(rows.stream().map(OccupiedRow::accountId).toList()));
        Map<Long, Occupation> occupied = new HashMap<>();
        rows.forEach(row -> occupied.put(row.tableId(), new Occupation(new Responsible(row.waiterId(), row.waiterName()),
                new AccountRef(row.accountId(), row.version(), row.ticketNumber(), withOrders.contains(row.accountId())))));
        return occupied;
    }
}
