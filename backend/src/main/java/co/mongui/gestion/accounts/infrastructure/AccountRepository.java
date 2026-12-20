package co.mongui.gestion.accounts.infrastructure;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import jakarta.persistence.LockModeType;

public interface AccountRepository extends JpaRepository<Account, Long> {

    /** Cuenta viva de una mesa, ni cobrada ni cancelada (a lo sumo una: lo garantiza el índice único parcial). */
    @Query("""
            select a from Account a where a.tableId = :tableId
              and a.status not in (co.mongui.gestion.accounts.domain.AccountStatus.CLOSED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.CANCELLED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.VOIDED)
            """)
    Optional<Account> findNotClosedByTable(@Param("tableId") Long tableId);

    /** Solo el id de la cuenta viva de una mesa: quien va a bloquearla la carga después, ya bloqueada, sin estado viejo. */
    @Query("""
            select a.id from Account a where a.tableId = :tableId
              and a.status not in (co.mongui.gestion.accounts.domain.AccountStatus.CLOSED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.CANCELLED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.VOIDED)
            """)
    Optional<Long> findNotClosedIdByTable(@Param("tableId") Long tableId);

    /** La cuenta bloqueada (FOR UPDATE): serializa comandas, cancelaciones y cambios de estado sobre ella. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Account a where a.id = :id")
    Optional<Account> lockById(@Param("id") Long id);

    @Query("select a from Account a where a.status in :statuses order by a.openedAt desc, a.id desc")
    List<Account> findByStatuses(@Param("statuses") Collection<AccountStatus> statuses);

    @Query("select a from Account a where a.waiterId = :waiterId and a.status in :statuses order by a.openedAt desc, a.id desc")
    List<Account> findByWaiterAndStatuses(@Param("waiterId") Long waiterId,
            @Param("statuses") Collection<AccountStatus> statuses);

    /** Mesa ocupada, su responsable y su cuenta: una fila por cuenta viva. */
    @Query("""
            select new co.mongui.gestion.accounts.infrastructure.OccupiedRow(a.tableId, u.id, u.fullName, a.id,
                a.version, a.ticketNumber)
            from Account a join co.mongui.gestion.users.domain.AppUser u on u.id = a.waiterId
            where a.status not in (co.mongui.gestion.accounts.domain.AccountStatus.CLOSED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.CANCELLED,
                                   co.mongui.gestion.accounts.domain.AccountStatus.VOIDED)
            """)
    List<OccupiedRow> findOccupied();

    @Query(value = "select nextval('account_ticket_seq')", nativeQuery = true)
    long nextTicketNumber();
}
