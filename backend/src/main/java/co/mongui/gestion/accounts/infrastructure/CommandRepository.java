package co.mongui.gestion.accounts.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.accounts.domain.Command;

public interface CommandRepository extends JpaRepository<Command, Long> {

    List<Command> findByAccountIdOrderBySequenceAsc(Long accountId);

    /** Mayor número de comanda de la cuenta (0 si no tiene). Se lee con la cuenta bloqueada. */
    @Query("select coalesce(max(c.sequence), 0) from Command c where c.accountId = :accountId")
    int maxSequence(@Param("accountId") Long accountId);
}
