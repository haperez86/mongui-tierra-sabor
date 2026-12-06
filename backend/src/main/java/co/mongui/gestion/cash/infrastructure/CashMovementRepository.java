package co.mongui.gestion.cash.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.cash.domain.CashMovement;
import co.mongui.gestion.cash.domain.CashMovementType;

public interface CashMovementRepository extends JpaRepository<CashMovement, Long> {

    List<CashMovement> findByCashSessionIdOrderByCreatedAtAscIdAsc(Long cashSessionId);

    @Query("select coalesce(sum(m.amount), 0) from CashMovement m where m.cashSessionId = :sessionId and m.type = :type")
    long sumBySessionAndType(@Param("sessionId") Long sessionId, @Param("type") CashMovementType type);

    /** Ingresos y egresos por turno y tipo (una sola consulta para varios turnos): {@code [sessionId, type, total]}. */
    @Query("select m.cashSessionId, m.type, sum(m.amount) from CashMovement m where m.cashSessionId in :sessionIds"
            + " group by m.cashSessionId, m.type")
    List<Object[]> sumBySessionsAndType(@Param("sessionIds") java.util.Collection<Long> sessionIds);
}
