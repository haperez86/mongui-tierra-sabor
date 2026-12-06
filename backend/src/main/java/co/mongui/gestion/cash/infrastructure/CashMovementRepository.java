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
}
