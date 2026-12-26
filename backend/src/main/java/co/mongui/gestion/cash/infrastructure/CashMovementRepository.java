package co.mongui.gestion.cash.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.cash.domain.CashMovement;
import co.mongui.gestion.cash.domain.CashMovementType;

public interface CashMovementRepository extends JpaRepository<CashMovement, Long>, JpaSpecificationExecutor<CashMovement> {

    /**
     * Anula los movimientos vivos de una caja (corrección del administrador); devuelve cuántos. No limpia el contexto de
     * persistencia: quien llama tiene la caja cargada y sus cambios pendientes se descartarían.
     */
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true)
    @Query("update CashMovement m set m.voidedAt = :now where m.cashSessionId = :sessionId and m.voidedAt is null")
    int voidBySession(@Param("sessionId") Long sessionId, @Param("now") java.time.Instant now);

    List<CashMovement> findByCashSessionIdOrderByCreatedAtAscIdAsc(Long cashSessionId);

    @Query("select coalesce(sum(m.amount), 0) from CashMovement m where m.cashSessionId = :sessionId and m.type = :type"
            + " and m.voidedAt is null")
    long sumBySessionAndType(@Param("sessionId") Long sessionId, @Param("type") CashMovementType type);

    /** Ingresos y egresos por turno y tipo (una sola consulta para varios turnos): {@code [sessionId, type, total]}. */
    @Query("select m.cashSessionId, m.type, sum(m.amount) from CashMovement m where m.cashSessionId in :sessionIds"
            + " and m.voidedAt is null group by m.cashSessionId, m.type")
    List<Object[]> sumBySessionsAndType(@Param("sessionIds") java.util.Collection<Long> sessionIds);
}
