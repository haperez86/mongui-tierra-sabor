package co.mongui.gestion.tables.infrastructure;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.tables.domain.DiningTable;
import jakarta.persistence.LockModeType;

public interface DiningTableRepository extends JpaRepository<DiningTable, Long> {

    boolean existsByNumberAndActiveTrue(int number);

    boolean existsByNumberAndActiveTrueAndIdNot(int number, Long id);

    boolean existsByNumberAndActiveFalse(int number);

    @Query("select t from DiningTable t order by t.number, t.id")
    List<DiningTable> findAllOrdered();

    @Query("select t from DiningTable t where t.active = true order by t.number, t.id")
    List<DiningTable> findActiveOrdered();

    /** Todas las mesas con ese número (varias si hay desactivadas), para resolver un QR. */
    List<DiningTable> findByNumber(int number);

    /**
     * La mesa bloqueada por id (FOR UPDATE), para las acciones del administrador que la modifican: se serializan con
     * los intentos de PIN en vez de fallar con un conflicto de versión cuando coinciden con una ráfaga de intentos.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from DiningTable t where t.id = :id")
    Optional<DiningTable> lockById(@Param("id") Long id);

    /**
     * La mesa activa con ese número, bloqueada (FOR UPDATE): los intentos de PIN sobre la misma mesa se serializan,
     * así el contador de fallos y el bloqueo son atómicos ante intentos concurrentes.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from DiningTable t where t.number = :number and t.active = true")
    Optional<DiningTable> lockActiveByNumber(@Param("number") int number);
}
