package co.mongui.gestion.restaurant.infrastructure;

import org.springframework.data.jpa.repository.JpaRepository;

import co.mongui.gestion.restaurant.domain.RestaurantLogo;

public interface RestaurantLogoRepository extends JpaRepository<RestaurantLogo, Short> {
}
