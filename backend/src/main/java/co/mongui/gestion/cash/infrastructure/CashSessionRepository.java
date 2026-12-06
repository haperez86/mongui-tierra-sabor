package co.mongui.gestion.cash.infrastructure;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.cash.domain.CashSession;
import jakarta.persistence.LockModeType;

public interface CashSessionRepository extends JpaRepository<CashSession, Long> {

    /** El turno abierto, sin bloquearlo (consulta). */
    @Query("select s from CashSession s where s.status = co.mongui.gestion.cash.domain.CashSessionStatus.OPEN")
    Optional<CashSession> findOpen();

    /**
     * El turno abierto bloqueado (FOR UPDATE): serializa cobros, movimientos, conteos y cierre. Orden de bloqueos: la
     * cuenta primero y el turno después (el cobro); el cierre solo toma el turno, así que no se invierten.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from CashSession s where s.status = co.mongui.gestion.cash.domain.CashSessionStatus.OPEN")
    Optional<CashSession> lockOpen();

    /** Efectivo cobrado en el turno: líneas de pago de medios en efectivo de los pagos asociados a él. */
    @Query(value = """
            select coalesce(sum(pl.amount), 0)
            from payment_line pl
            join payment p on p.id = pl.payment_id
            join payment_method m on m.code = pl.method_code
            where p.cash_session_id = :sessionId and m.is_cash
            """, nativeQuery = true)
    long sumCashPayments(@Param("sessionId") Long sessionId);
}
