package co.mongui.gestion.accounts.infrastructure;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.accounts.domain.CommandItem;
import jakarta.persistence.LockModeType;

public interface CommandItemRepository extends JpaRepository<CommandItem, Long> {

    List<CommandItem> findByAccountIdOrderByIdAsc(Long accountId);

    List<CommandItem> findByCommandIdInOrderByIdAsc(Collection<Long> commandIds);

    /**
     * El plato bloqueado (FOR UPDATE): dos cambios de estado simultáneos del mismo plato se serializan y el segundo ve
     * el estado ya cambiado ({@code STALE_STATE}). Orden de bloqueos: cuenta, producto y, por último, platos; los
     * cambios de estado solo toman el plato, así que no invierten ese orden.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from CommandItem i where i.id = :id")
    java.util.Optional<CommandItem> lockById(@Param("id") Long id);

    /** Estados de los platos de la comanda que no están cancelados (los activos, RN-06). */
    @Query("select i.status from CommandItem i where i.commandId = :commandId "
            + "and i.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED")
    List<co.mongui.gestion.accounts.domain.ItemStatus> activeStatuses(@Param("commandId") Long commandId);

    /** Cuenta de un plato, sin cargar el plato (así el bloqueo posterior lee su estado actual, no uno en caché). */
    @Query("select i.accountId from CommandItem i where i.id = :id")
    java.util.Optional<Long> findAccountId(@Param("id") Long id);

    /**
     * Platos de cocina vivos (pendientes, en preparación o listos) con los datos de su comanda y de su mesa, del más
     * antiguo al más nuevo. El precio no se lee nunca: cocina no ve precios (CA-15).
     */
    @Query("""
            select new co.mongui.gestion.accounts.infrastructure.KitchenRow(c.id, c.sequence, c.sentAt, t.number,
                i.id, i.productName, i.quantity, i.note, i.status, i.readyAt)
            from CommandItem i
            join Command c on c.id = i.commandId
            join Account a on a.id = i.accountId
            join co.mongui.gestion.tables.domain.DiningTable t on t.id = a.tableId
            where i.routesToKitchen = true
              and i.status in (co.mongui.gestion.accounts.domain.ItemStatus.PENDING,
                               co.mongui.gestion.accounts.domain.ItemStatus.IN_PREPARATION,
                               co.mongui.gestion.accounts.domain.ItemStatus.READY)
            order by c.sentAt, c.id, i.id
            """)
    List<KitchenRow> findKitchenBoard();

    /**
     * Platos no cancelados de una cuenta como filas sueltas (no entidades): quien libera la mesa decide con ellas y
     * carga cada plato después, ya bloqueado, para no leer un estado viejo en caché.
     */
    @Query("""
            select new co.mongui.gestion.accounts.infrastructure.LiveItemRow(i.id, i.status, i.unitPrice * i.quantity)
            from CommandItem i
            where i.accountId = :accountId and i.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED
            order by i.id
            """)
    List<LiveItemRow> findLiveRows(@Param("accountId") Long accountId);

    /** Ids de las cuentas, entre {@code accountIds}, con al menos un plato no cancelado (tienen pedidos). */
    @Query("""
            select distinct i.accountId from CommandItem i
            where i.accountId in :accountIds and i.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED
            """)
    List<Long> accountIdsWithOrders(@Param("accountIds") Collection<Long> accountIds);

    /** Total cobrable por cuenta (los platos cancelados no cuentan): pares {@code [accountId, total]}. */
    @Query("""
            select i.accountId, sum(i.unitPrice * i.quantity) from CommandItem i
            where i.accountId in :accountIds and i.status <> co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED
            group by i.accountId
            """)
    List<Object[]> totalsByAccount(@Param("accountIds") Collection<Long> accountIds);
}
