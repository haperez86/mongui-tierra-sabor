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

    /** Mesas con una cuenta no cerrada, por id de mesa. */
    Map<Long, Responsible> occupiedTables();
}
