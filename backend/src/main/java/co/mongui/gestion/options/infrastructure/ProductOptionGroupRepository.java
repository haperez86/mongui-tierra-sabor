package co.mongui.gestion.options.infrastructure;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import co.mongui.gestion.options.domain.ProductOptionGroup;

public interface ProductOptionGroupRepository extends JpaRepository<ProductOptionGroup, ProductOptionGroup.Key> {

    List<ProductOptionGroup> findByProductIdInOrderByProductIdAscSortOrderAscGroupIdAsc(Collection<Long> productIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from ProductOptionGroup p where p.productId = :productId")
    void deleteByProduct(@Param("productId") Long productId);

    /** Pairs (group id, number of products using it). */
    @Query("select p.groupId, count(p) from ProductOptionGroup p group by p.groupId")
    List<Object[]> countProductsByGroup();
}
