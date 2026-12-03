package co.mongui.gestion.tables.api;

import co.mongui.gestion.tables.domain.DiningTable;

/**
 * Mesa sin ningún dato de acceso (ni token ni PIN). {@code status}: FREE o INACTIVE; "ocupada" llega con las cuentas.
 */
public record TableResponse(Long id, int number, int capacity, boolean active, String status) {

    public static TableResponse from(DiningTable table) {
        return new TableResponse(table.getId(), table.getNumber(), table.getCapacity(), table.isActive(),
                table.isActive() ? "FREE" : "INACTIVE");
    }
}
