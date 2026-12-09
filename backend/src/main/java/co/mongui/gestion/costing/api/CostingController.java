package co.mongui.gestion.costing.api;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.costing.application.CostingService;
import co.mongui.gestion.costing.application.CostingService.Filter;
import co.mongui.gestion.costing.application.CostingService.SortKey;
import co.mongui.gestion.costing.application.CostingService.Status;
import co.mongui.gestion.shared.api.PageResponse;
import co.mongui.gestion.shared.error.BusinessException;

/** Costos y margen estimado de los productos del menú: solo lectura y solo el administrador. */
@RestController
@RequestMapping("/api/v1/costing/products")
@PreAuthorize("hasRole('ADMIN')")
class CostingController {

    private final CostingService service;

    CostingController(CostingService service) {
        this.service = service;
    }

    /** {@code sort}: name, price, cost, margin o marginPercent; {@code direction}: asc o desc. */
    @GetMapping
    PageResponse<ProductCostResponse> list(@RequestParam(required = false) String q,
            @RequestParam(required = false) Status status, @RequestParam(required = false) Boolean active,
            @RequestParam(defaultValue = "name") String sort, @RequestParam(defaultValue = "asc") String direction,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.of(service.list(new Filter(q, status, active), sortKey(sort), descending(direction), page,
                size), ProductCostResponse::summary);
    }

    @GetMapping("/{id}")
    ProductCostResponse get(@PathVariable long id) {
        return ProductCostResponse.detail(service.get(id));
    }

    private static SortKey sortKey(String sort) {
        return switch (sort) {
            case "name" -> SortKey.NAME;
            case "price" -> SortKey.PRICE;
            case "cost" -> SortKey.COST;
            case "margin" -> SortKey.MARGIN;
            case "marginPercent" -> SortKey.MARGIN_PERCENT;
            default -> throw BusinessException.rule("El orden «" + sort + "» no es válido.");
        };
    }

    private static boolean descending(String direction) {
        return switch (direction) {
            case "asc" -> false;
            case "desc" -> true;
            default -> throw BusinessException.rule("El sentido «" + direction + "» no es válido.");
        };
    }
}
