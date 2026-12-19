package co.mongui.gestion.tables.api;

import com.fasterxml.jackson.annotation.JsonInclude;

import co.mongui.gestion.tables.application.TableOccupancy;
import co.mongui.gestion.tables.domain.DiningTable;

/**
 * Mesa sin ningún dato de acceso (ni token ni PIN). {@code status}: FREE, OCCUPIED o INACTIVE. En una mesa ocupada,
 * {@code account.waiter} trae solo el id y el nombre del responsable. Para quien libera mesas (administrador y cajero),
 * {@code account} trae además el id, la versión de lo cobrable (el {@code expectedVersion} de liberar), el ticket y si
 * tiene pedidos; el mesero no los recibe.
 */
public record TableResponse(Long id, int number, int capacity, boolean active, String status,
        @JsonInclude(JsonInclude.Include.NON_NULL) Account account) {

    /** El id, la versión, el ticket y {@code hasOrders} solo van a quien libera mesas (administrador y cajero). */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Account(Long id, Long version, Long ticketNumber, Boolean hasOrders, Waiter waiter) {
    }

    public record Waiter(Long id, String name) {
    }

    /** Sin información de cuentas: FREE o INACTIVE (lo usa la identificación de la mesa por QR o PIN). */
    public static TableResponse from(DiningTable table) {
        return from(table, null, false);
    }

    public static TableResponse from(DiningTable table, TableOccupancy.Occupation occupation, boolean withAccount) {
        if (!table.isActive()) {
            return new TableResponse(table.getId(), table.getNumber(), table.getCapacity(), false, "INACTIVE", null);
        }
        if (occupation == null) {
            return new TableResponse(table.getId(), table.getNumber(), table.getCapacity(), true, "FREE", null);
        }
        return new TableResponse(table.getId(), table.getNumber(), table.getCapacity(), true, "OCCUPIED",
                new Account(withAccount ? occupation.account().id() : null,
                        withAccount ? occupation.account().version() : null,
                        withAccount ? occupation.account().ticketNumber() : null,
                        withAccount ? occupation.account().hasOrders() : null,
                        new Waiter(occupation.responsible().id(), occupation.responsible().name())));
    }
}
