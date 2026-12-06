package co.mongui.gestion.inventory.api;

import java.util.List;

import co.mongui.gestion.inventory.application.RecipeService;

/** Receta de un producto: ingredientes con la cantidad base por porción. Solo la recibe el administrador. */
public record RecipeResponse(Long productId, String productName, List<Line> lines) {

    public record Line(Long inventoryItemId, String itemName, String unitType, String unit, long quantity,
            boolean itemActive) {
    }

    public static RecipeResponse from(RecipeService.RecipeView view) {
        return new RecipeResponse(view.product().getId(), view.product().getName(), view.lines().stream()
                .map(l -> new Line(l.item().getId(), l.item().getName(), l.item().getUnitType().name(),
                        l.item().getUnit(), l.line().getQuantity(), l.item().isActive()))
                .toList());
    }
}
