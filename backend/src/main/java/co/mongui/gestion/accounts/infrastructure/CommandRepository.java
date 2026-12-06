package co.mongui.gestion.accounts.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.accounts.domain.Command;

public interface CommandRepository extends JpaRepository<Command, Long> {

    List<Command> findByAccountIdOrderBySequenceAsc(Long accountId);

    /** Comandas enviadas en el rango [from, to), la más reciente primero (consulta del administrador). */
    @Query("select c from Command c where c.sentAt >= :from and c.sentAt < :to order by c.sentAt desc, c.id desc")
    List<Command> findSentBetween(@Param("from") java.time.Instant from, @Param("to") java.time.Instant to);

    /**
     * La comanda bloqueada (FOR UPDATE). Quien evalúa el resumen "comanda completa" la bloquea antes de contar los
     * platos: dos platos que pasan a {@code READY} a la vez se serializan y el segundo ve al primero ya confirmado,
     * así el resumen no se pierde. Orden de bloqueos: plato y luego comanda (la cancelación toma antes la cuenta).
     */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Command c where c.id = :id")
    java.util.Optional<Command> lockById(@Param("id") Long id);

    /** Mayor número de comanda de la cuenta (0 si no tiene). Se lee con la cuenta bloqueada. */
    @Query("select coalesce(max(c.sequence), 0) from Command c where c.accountId = :accountId")
    int maxSequence(@Param("accountId") Long accountId);
}
