package co.mongui.gestion.restaurant.infrastructure;

import org.springframework.data.jpa.repository.JpaRepository;

import co.mongui.gestion.restaurant.domain.RestaurantProfile;

public interface RestaurantProfileRepository extends JpaRepository<RestaurantProfile, Short> {
}
