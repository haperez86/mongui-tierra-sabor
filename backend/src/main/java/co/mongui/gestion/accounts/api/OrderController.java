package co.mongui.gestion.accounts.api;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.accounts.application.OrderQueryService;
import co.mongui.gestion.accounts.domain.ItemStatus;

/** Supervisión de pedidos (solo lectura, solo ADMIN): comandas de un rango de días con sus platos y estados. */
@RestController
@RequestMapping("/api/v1/orders")
class OrderController {

    private final OrderQueryService orders;

    OrderController(OrderQueryService orders) {
        this.orders = orders;
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    OrderResponse.Page list(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) Integer table, @RequestParam(required = false) ItemStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "" + OrderQueryService.DEFAULT_PAGE_SIZE) int size) {
        var result = orders.search(from, to, table, status, page, size);
        return new OrderResponse.Page(result.orders().stream().map(OrderResponse::from).toList(), result.page(),
                result.size(), result.totalElements(), result.totalPages());
    }
}
