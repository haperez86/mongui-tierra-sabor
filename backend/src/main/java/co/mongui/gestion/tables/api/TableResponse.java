package co.mongui.gestion.tables.api;

import com.fasterxml.jackson.annotation.JsonInclude;

import co.mongui.gestion.tables.application.TableOccupancy;
import co.mongui.gestion.tables.domain.DiningTable;

/**
 * Mesa sin ningún dato de acceso (ni token ni PIN). {@code status}: FREE, OCCUPIED o INACTIVE. En una mesa ocupada,
 * {@code account.waiter} trae solo el id y el nombre del responsable.
 */
public record TableResponse(Long id, int number, int capacity, boolean active, String status,
        @JsonInclude(JsonInclude.Include.NON_NULL) Account account) {

    public record Account(Waiter waiter) {
    }

    public record Waiter(Long id, String name) {
    }

    /** Sin información de cuentas: FREE o INACTIVE (lo usa la identificación de la mesa por QR o PIN). */
    public static TableResponse from(DiningTable table) {
        return from(table, null);
    }

    public static TableResponse from(DiningTable table, TableOccupancy.Responsible responsible) {
        if (!table.isActive()) {
            return new TableResponse(table.getId(), table.getNumber(), table.getCapacity(), false, "INACTIVE", null);
        }
        if (responsible == null) {
            return new TableResponse(table.getId(), table.getNumber(), table.getCapacity(), true, "FREE", null);
        }
        return new TableResponse(table.getId(), table.getNumber(), table.getCapacity(), true, "OCCUPIED",
                new Account(new Waiter(responsible.id(), responsible.name())));
    }
}
