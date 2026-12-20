package co.mongui.gestion.accounts.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.accounts.domain.Command;

public interface CommandRepository extends JpaRepository<Command, Long> {

    List<Command> findByAccountIdOrderBySequenceAsc(Long accountId);

    /**
     * Comandas enviadas en el rango [from, to), la más reciente primero (supervisión del administrador). Los filtros y
     * la paginación los resuelve la base de datos: una página de {@code pageable} y el total de coincidencias.
     *
     * <p>Mesa: la de la cuenta de la comanda. Estado: la comanda coincide si alguno de sus platos lo tiene (un
     * {@code exists}, así que una comanda con varios platos del mismo estado no se repite). Sin parámetros nulos:
     * {@code anyTable} y {@code anyStatus} desactivan el filtro y {@code table} y {@code status} entonces se ignoran,
     * porque PostgreSQL no siempre infiere el tipo de un parámetro nulo. Una comanda sin platos activos (todos cancelados)
     * no aparece, salvo que se busque justamente el estado cancelado.
     */
    @Query(value = """
            select c from Command c
            where c.sentAt >= :from and c.sentAt < :to
              and (:anyTable = true or exists (
                    select 1 from Account a join DiningTable t on t.id = a.tableId
                    where a.id = c.accountId and t.number = :table))
              and (:anyStatus = true or exists (
                    select 1 from CommandItem i where i.commandId = c.id and i.status = :status))
              and (exists (select 1 from CommandItem x where x.commandId = c.id
                             and x.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED)
                   or (:anyStatus = false and :status = co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED))
            order by c.sentAt desc, c.id desc
            """,
            countQuery = """
            select count(c) from Command c
            where c.sentAt >= :from and c.sentAt < :to
              and (:anyTable = true or exists (
                    select 1 from Account a join DiningTable t on t.id = a.tableId
                    where a.id = c.accountId and t.number = :table))
              and (:anyStatus = true or exists (
                    select 1 from CommandItem i where i.commandId = c.id and i.status = :status))
              and (exists (select 1 from CommandItem x where x.commandId = c.id
                             and x.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED)
                   or (:anyStatus = false and :status = co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED))
            """)
    org.springframework.data.domain.Page<Command> searchSent(@Param("from") java.time.Instant from, @Param("to") java.time.Instant to,
            @Param("anyTable") boolean anyTable, @Param("table") int table,
            @Param("anyStatus") boolean anyStatus, @Param("status") co.mongui.gestion.accounts.domain.ItemStatus status,
            org.springframework.data.domain.Pageable pageable);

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
