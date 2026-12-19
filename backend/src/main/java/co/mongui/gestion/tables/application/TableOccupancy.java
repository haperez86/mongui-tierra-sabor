package co.mongui.gestion.tables.application;

import java.util.Map;

/**
 * Qué mesas están ocupadas y quién las atiende. Lo implementan las cuentas: así las mesas no dependen del módulo de
 * cuentas. Solo expone el id y el nombre del responsable, nada más del mesero.
 */
public interface TableOccupancy {

    /** Responsable de una mesa ocupada. */
    record Responsible(long id, String name) {
    }

    /**
     * Cuenta viva de una mesa ocupada: su id, la versión de lo cobrable (la que se envía como {@code expectedVersion}
     * al liberar), el número de ticket y si tiene pedidos (algún plato no cancelado).
     */
    record AccountRef(long id, long version, long ticketNumber, boolean hasOrders) {
    }

    /** Ocupación de una mesa: quién la atiende y cuál es su cuenta. */
    record Occupation(Responsible responsible, AccountRef account) {
    }

    /** Mesas con una cuenta viva (ni cobrada ni cancelada), por id de mesa. */
    Map<Long, Occupation> occupiedTables();
}
