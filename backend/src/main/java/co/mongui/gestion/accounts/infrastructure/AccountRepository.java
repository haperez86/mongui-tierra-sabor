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

    /** Cuenta no cerrada de una mesa (a lo sumo una: lo garantiza el índice único parcial). */
    @Query("select a from Account a where a.tableId = :tableId and a.status <> co.mongui.gestion.accounts.domain.AccountStatus.CLOSED")
    Optional<Account> findNotClosedByTable(@Param("tableId") Long tableId);

    /** La cuenta bloqueada (FOR UPDATE): serializa comandas, cancelaciones y cambios de estado sobre ella. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Account a where a.id = :id")
    Optional<Account> lockById(@Param("id") Long id);

    @Query("select a from Account a where a.status in :statuses order by a.openedAt desc, a.id desc")
    List<Account> findByStatuses(@Param("statuses") Collection<AccountStatus> statuses);

    @Query("select a from Account a where a.waiterId = :waiterId and a.status in :statuses order by a.openedAt desc, a.id desc")
    List<Account> findByWaiterAndStatuses(@Param("waiterId") Long waiterId,
            @Param("statuses") Collection<AccountStatus> statuses);

    /** Mesa ocupada y su responsable: una fila por cuenta no cerrada. */
    @Query("""
            select new co.mongui.gestion.accounts.infrastructure.OccupiedRow(a.tableId, u.id, u.fullName)
            from Account a join co.mongui.gestion.users.domain.AppUser u on u.id = a.waiterId
            where a.status <> co.mongui.gestion.accounts.domain.AccountStatus.CLOSED
            """)
    List<OccupiedRow> findOccupied();

    @Query(value = "select nextval('account_ticket_seq')", nativeQuery = true)
    long nextTicketNumber();
}
