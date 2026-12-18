package co.mongui.gestion.inventory.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;

import co.mongui.gestion.inventory.application.AvailabilityCalculator.Ingredient;
import co.mongui.gestion.inventory.application.AvailabilityCalculator.Result;
import co.mongui.gestion.menu.domain.StockMode;

/** Disponibilidad (R13): pura, sin base de datos. */
class AvailabilityCalculatorTest {

    @Test
    void decimalQuantitiesGiveExactWholePortions() {
        // 20,550 g at 6,850 g per portion is exactly 3 portions; 20,549 g is 2 (no float rounding up).
        Ingredient exact = new Ingredient(1, "item1", new java.math.BigDecimal("20.550"), new java.math.BigDecimal("6.850"), true);
        Ingredient short1 = new Ingredient(1, "item1", new java.math.BigDecimal("20.549"), new java.math.BigDecimal("6.850"), true);
        assertThat(AvailabilityCalculator.calculate(StockMode.RECIPE, List.of(exact)).portions()).isEqualTo(3L);
        assertThat(AvailabilityCalculator.calculate(StockMode.RECIPE, List.of(short1)).portions()).isEqualTo(2L);
    }

    private static Ingredient ing(long id, long onHand, long perPortion, boolean active) {
        return new Ingredient(id, "item" + id, onHand, perPortion, active);
    }

    @Test
    void uncontrolledProductHasNoPortionsAndIsAvailable() {
        Result r = AvailabilityCalculator.calculate(StockMode.NONE, List.of());
        assertThat(r.portions()).isNull();
        assertThat(r.available()).isTrue();
        assertThat(r.limiting()).isNull();
        assertThat(r.reason()).isNull();
    }

    @Test
    void itemModeIsFloorOfStockOverUnitsPerSale() {
        Result r = AvailabilityCalculator.calculate(StockMode.ITEM, List.of(ing(1, 7, 2, true)));
        assertThat(r.portions()).isEqualTo(3);
        assertThat(r.available()).isTrue();
        assertThat(r.limiting().itemId()).isEqualTo(1);
    }

    @Test
    void itemModeWithLessThanOnePortionIsUnavailable() {
        Result r = AvailabilityCalculator.calculate(StockMode.ITEM, List.of(ing(1, 1, 2, true)));
        assertThat(r.portions()).isZero();
        assertThat(r.available()).isFalse();
        assertThat(r.reason()).isEqualTo(AvailabilityCalculator.OUT_OF_STOCK);
    }

    @Test
    void itemModeWithInactiveItemIsZeroAndItemInactive() {
        Result r = AvailabilityCalculator.calculate(StockMode.ITEM, List.of(ing(1, 100, 1, false)));
        assertThat(r.portions()).isZero();
        assertThat(r.available()).isFalse();
        assertThat(r.reason()).isEqualTo(AvailabilityCalculator.ITEM_INACTIVE);
        assertThat(r.limiting().itemId()).isEqualTo(1);
    }

    @Test
    void recipeTakesTheSmallestQuotient() {
        Result r = AvailabilityCalculator.calculate(StockMode.RECIPE,
                List.of(ing(1, 1000, 100, true), ing(2, 500, 250, true), ing(3, 9, 3, true)));
        assertThat(r.portions()).isEqualTo(2);
        assertThat(r.limiting().itemId()).isEqualTo(2);
        assertThat(r.available()).isTrue();
    }

    @Test
    void recipeTieGoesToTheLowestItemId() {
        Result r = AvailabilityCalculator.calculate(StockMode.RECIPE,
                List.of(ing(9, 10, 5, true), ing(4, 20, 10, true), ing(7, 6, 3, true)));
        assertThat(r.portions()).isEqualTo(2);
        assertThat(r.limiting().itemId()).isEqualTo(4);
    }

    @Test
    void recipeWithAnInactiveIngredientIsZeroEvenWithPlentyOfStock() {
        Result r = AvailabilityCalculator.calculate(StockMode.RECIPE,
                List.of(ing(1, 10_000, 1, true), ing(5, 10_000, 1, false), ing(3, 10_000, 1, false)));
        assertThat(r.portions()).isZero();
        assertThat(r.available()).isFalse();
        assertThat(r.reason()).isEqualTo(AvailabilityCalculator.ITEM_INACTIVE);
        assertThat(r.limiting().itemId()).isEqualTo(3);
    }

    @Test
    void recipeOutOfStockNamesTheLimitingItem() {
        Result r = AvailabilityCalculator.calculate(StockMode.RECIPE,
                List.of(ing(1, 1000, 100, true), ing(2, 0, 250, true)));
        assertThat(r.portions()).isZero();
        assertThat(r.available()).isFalse();
        assertThat(r.reason()).isEqualTo(AvailabilityCalculator.OUT_OF_STOCK);
        assertThat(r.limiting().itemId()).isEqualTo(2);
    }

    @Test
    void availableMatchesPortionsInEveryCase() {
        for (long onHand : new long[] { 0, 1, 99, 100, 101, 1_000_000_000L }) {
            Result r = AvailabilityCalculator.calculate(StockMode.ITEM, List.of(ing(1, onHand, 100, true)));
            assertThat(r.available()).isEqualTo(r.portions() >= 1);
        }
    }
}
