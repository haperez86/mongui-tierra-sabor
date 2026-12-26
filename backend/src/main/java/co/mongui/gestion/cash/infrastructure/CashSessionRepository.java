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
    @Lock(LockModeType.PESSIMISTIC_FORCE_INCREMENT)
    @Query("select s from CashSession s where s.status = co.mongui.gestion.cash.domain.CashSessionStatus.OPEN")
    Optional<CashSession> lockOpen();

    /** Un turno cualquiera bloqueado (anulación del administrador). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from CashSession s where s.id = :id")
    Optional<CashSession> lockById(@Param("id") Long id);

    /** Pagos activos (no anulados) del turno: sin ninguno, el turno se puede anular. */
    @Query(value = "select count(*) from payment where cash_session_id = :sessionId and status = 'ACTIVE'", nativeQuery = true)
    long countActivePayments(@Param("sessionId") Long sessionId);

    /** Efectivo cobrado en el turno: líneas de pago de medios en efectivo de los pagos asociados a él. */
    @Query(value = """
            select coalesce(sum(pl.amount), 0)
            from payment_line pl
            join payment p on p.id = pl.payment_id
            join payment_method m on m.code = pl.method_code
            where p.cash_session_id = :sessionId and p.status = 'ACTIVE' and m.is_cash
            """, nativeQuery = true)
    long sumCashPayments(@Param("sessionId") Long sessionId);

    /**
     * Ventas del turno por medio que NO es efectivo (Nequi, Daviplata, transferencia, tarjeta...): {@code [methodCode,
     * total]}. Nunca se suman al efectivo del cajón.
     */
    @Query(value = """
            select pl.method_code, coalesce(sum(pl.amount), 0)
            from payment_line pl
            join payment p on p.id = pl.payment_id
            join payment_method m on m.code = pl.method_code
            where p.cash_session_id = :sessionId and p.status = 'ACTIVE' and not m.is_cash
            group by pl.method_code
            """, nativeQuery = true)
    java.util.List<Object[]> sumElectronicPaymentsByMethod(@Param("sessionId") Long sessionId);

    /** Turnos en esos estados abiertos en el rango [from, to), el más reciente primero (historial del administrador). */
    @Query(value = "select s from CashSession s where s.status in :statuses"
            + " and s.openedAt >= :from and s.openedAt < :to order by s.openedAt desc, s.id desc",
            countQuery = "select count(s) from CashSession s where s.status in :statuses"
                    + " and s.openedAt >= :from and s.openedAt < :to")
    org.springframework.data.domain.Page<CashSession> findOpenedBetween(
            @Param("statuses") java.util.Collection<co.mongui.gestion.cash.domain.CashSessionStatus> statuses,
            @Param("from") java.time.Instant from, @Param("to") java.time.Instant to,
            org.springframework.data.domain.Pageable pageable);

    /** Efectivo cobrado por turno (una sola consulta para varios turnos): {@code [sessionId, total]}. */
    @Query(value = """
            select p.cash_session_id, coalesce(sum(pl.amount), 0)
            from payment_line pl
            join payment p on p.id = pl.payment_id
            join payment_method m on m.code = pl.method_code
            where p.cash_session_id in (:sessionIds) and p.status = 'ACTIVE' and m.is_cash
            group by p.cash_session_id
            """, nativeQuery = true)
    java.util.List<Object[]> sumCashPaymentsBySession(@Param("sessionIds") java.util.Collection<Long> sessionIds);
}
