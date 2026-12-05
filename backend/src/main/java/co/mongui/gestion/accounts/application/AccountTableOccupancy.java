package co.mongui.gestion.accounts.application;

import java.util.HashMap;
import java.util.Map;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.tables.application.TableOccupancy;

/** Mesas ocupadas según las cuentas no cerradas. */
@Component
class AccountTableOccupancy implements TableOccupancy {

    private final AccountRepository accounts;

    AccountTableOccupancy(AccountRepository accounts) {
        this.accounts = accounts;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, Responsible> occupiedTables() {
        Map<Long, Responsible> occupied = new HashMap<>();
        accounts.findOccupied()
                .forEach(row -> occupied.put(row.tableId(), new Responsible(row.waiterId(), row.waiterName())));
        return occupied;
    }
}
