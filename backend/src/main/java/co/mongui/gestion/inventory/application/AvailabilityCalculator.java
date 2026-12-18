package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
import java.util.List;

import co.mongui.gestion.menu.domain.StockMode;

/**
 * Cálculo puro de la disponibilidad de un producto (sin base de datos, para probarlo aislado).
 *
 * <p>NONE: sin control, siempre disponible. ITEM: existencia / unidades por venta. RECIPE: el menor cociente entre
 * existencia y cantidad por porción; si algún ingrediente está inactivo, 0 porciones. Empate: gana el artículo de
 * menor id. {@code available} es verdadero si no hay control o hay al menos una porción.
 */
public final class AvailabilityCalculator {

    public static final String ITEM_INACTIVE = "ITEM_INACTIVE";
    public static final String OUT_OF_STOCK = "OUT_OF_STOCK";

    private AvailabilityCalculator() {
    }

    /** Un ingrediente: artículo, existencia, lo que pide una porción y si está activo. */
    public record Ingredient(long itemId, String itemName, BigDecimal onHand, BigDecimal perPortion, boolean active) {

        /** Atajo para cantidades enteras en la unidad base. */
        public Ingredient(long itemId, String itemName, long onHand, long perPortion, boolean active) {
            this(itemId, itemName, BigDecimal.valueOf(onHand), BigDecimal.valueOf(perPortion), active);
        }
    }

    /**
     * Resultado: {@code portions} nulo = sin control; {@code limiting} es el artículo que limita (inactivo, o el de
     * menor cociente), nulo sin control; {@code reason} solo si no hay porciones.
     */
    public record Result(Long portions, boolean available, Ingredient limiting, String reason) {
    }

    public static Result calculate(StockMode mode, List<Ingredient> ingredients) {
        if (mode == null || mode == StockMode.NONE) {
            return new Result(null, true, null, null);
        }
        if (ingredients == null || ingredients.isEmpty()) {
            // Un modo controlado sin ingredientes es una inconsistencia: no se promete lo que no se puede preparar.
            return new Result(0L, false, null, OUT_OF_STOCK);
        }
        Ingredient inactive = null;
        for (Ingredient i : ingredients) {
            if (!i.active() && (inactive == null || i.itemId() < inactive.itemId())) {
                inactive = i;
            }
        }
        if (inactive != null) {
            return new Result(0L, false, inactive, ITEM_INACTIVE);
        }
        Ingredient limiting = null;
        long min = Long.MAX_VALUE;
        for (Ingredient i : ingredients) {
            // Cociente entero exacto: sin doubles, así 6,850 / 0,050 son 137 porciones y no 136,99999.
            long quotient = i.onHand().divideToIntegralValue(i.perPortion()).longValueExact();
            if (quotient < min || (quotient == min && i.itemId() < limiting.itemId())) {
                min = quotient;
                limiting = i;
            }
        }
        boolean available = min >= 1;
        return new Result(min, available, limiting, available ? null : OUT_OF_STOCK);
    }
}
