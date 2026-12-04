package co.mongui.gestion.inventory.api;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.inventory.application.AvailabilityService;

/** Disponibilidad del menú para el personal: qué productos publicados se pueden pedir, sin cantidades. */
@RestController
@RequestMapping("/api/v1/menu")
@PreAuthorize("hasAnyRole('ADMIN','CASHIER','WAITER','KITCHEN')")
class MenuAvailabilityController {

    private final AvailabilityService availability;

    MenuAvailabilityController(AvailabilityService availability) {
        this.availability = availability;
    }

    @GetMapping("/availability")
    List<MenuAvailabilityResponse> availability() {
        return availability.published().stream().map(MenuAvailabilityResponse::from).toList();
    }
}
