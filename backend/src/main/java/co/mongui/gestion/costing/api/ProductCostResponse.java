package co.mongui.gestion.costing.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import co.mongui.gestion.costing.application.CostingService.Ingredient;
import co.mongui.gestion.costing.application.CostingService.ProductCost;

/**
 * Costo teórico y margen bruto ESTIMADOS de un producto. {@code cost} es el costo completo con {@code COMPLETE} y el
 * costo MÍNIMO (parcial) con {@code INCOMPLETE}; {@code margin} y {@code marginPercent} solo existen con
 * {@code COMPLETE}. Pesos con 2 decimales; el porcentaje, con 2.
 */
public record ProductCostResponse(long productId, String name, String category, boolean active, String stockMode,
        long price, String status, boolean estimated, boolean costIsMinimum, BigDecimal cost, BigDecimal margin,
        BigDecimal marginPercent, long ingredientCount, long missingCount, List<IngredientResponse> ingredients) {

    /** Un insumo; {@code unitCost} (pesos por unidad base) y {@code lineCost} son nulos si no tiene compras recibidas. */
    public record IngredientResponse(long itemId, String itemName, BigDecimal quantity, String unit, BigDecimal unitCost,
            BigDecimal lineCost, String costStatus, Long purchaseId, Instant receivedAt) {

        static IngredientResponse from(Ingredient i) {
            return new IngredientResponse(i.itemId(), i.itemName(), i.quantity(), i.unit(), i.unitCost(),
                    i.lineCost(), i.hasCost() ? "COSTED" : "NO_COST", i.purchaseId(), i.receivedAt());
        }
    }

    /** El listado no trae el desglose; el detalle sí. */
    public static ProductCostResponse summary(ProductCost p) {
        return of(p, null);
    }

    public static ProductCostResponse detail(ProductCost p) {
        return of(p, p.ingredients().stream().map(IngredientResponse::from).toList());
    }

    private static ProductCostResponse of(ProductCost p, List<IngredientResponse> ingredients) {
        return new ProductCostResponse(p.productId(), p.name(), p.category(), p.active(), p.stockMode().name(),
                p.price(), p.status().name(), true, p.status() == co.mongui.gestion.costing.application.CostingService.Status.INCOMPLETE,
                p.cost(), p.margin(), p.marginPercent(), p.ingredients().size(), p.missingCount(), ingredients);
    }
}
