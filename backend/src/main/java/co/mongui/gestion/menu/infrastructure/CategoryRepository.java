package co.mongui.gestion.menu.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.menu.domain.Category;
import jakarta.persistence.LockModeType;

public interface CategoryRepository extends JpaRepository<Category, Long> {

    boolean existsByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);

    /** Todas, en el orden de la carta. */
    @Query("select c from Category c order by c.position, c.id")
    List<Category> findAllOrdered();

    /** Solo activas, en el orden de la carta. */
    @Query("select c from Category c where c.active = true order by c.position, c.id")
    List<Category> findActiveOrdered();

    /** Solo inactivas, en el orden de la carta. */
    @Query("select c from Category c where c.active = false order by c.position, c.id")
    List<Category> findInactiveOrdered();

    /** Todas bloqueadas (FOR UPDATE): serializa los movimientos de orden simultáneos. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Category c order by c.position, c.id")
    List<Category> lockAllOrdered();

    @Query("select coalesce(max(c.position), -1) from Category c")
    int maxPosition();

    @Query("select count(p) > 0 from Product p where p.category.id = :categoryId")
    boolean hasProducts(@Param("categoryId") Long categoryId);
}
