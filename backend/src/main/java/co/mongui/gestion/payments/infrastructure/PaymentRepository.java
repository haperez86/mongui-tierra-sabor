package co.mongui.gestion.payments.infrastructure;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import co.mongui.gestion.payments.domain.Payment;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    /** All payments of an account, voided ones included, oldest first. */
    List<Payment> findByAccountIdOrderByIdAsc(Long accountId);

    /** Only the account id, so the payment itself is loaded after the account row is locked. */
    @Query("select p.accountId from Payment p where p.id = ?1")
    Optional<Long> findAccountId(Long paymentId);

    /** Sum of the active payments of an account. Call it with the account row locked when it decides a write. */
    @Query("select coalesce(sum(p.total), 0) from Payment p where p.accountId = ?1 and p.status = 'ACTIVE'")
    long activeTotal(Long accountId);

    /** {@code [accountId, sum]} of the active payments of these accounts; accounts without payments are absent. */
    @Query("select p.accountId, sum(p.total) from Payment p where p.accountId in ?1 and p.status = 'ACTIVE' group by p.accountId")
    List<Object[]> activeTotals(Collection<Long> accountIds);
}
