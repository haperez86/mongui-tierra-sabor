package co.mongui.gestion.options.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import co.mongui.gestion.options.application.OptionGroupService.Range;
import co.mongui.gestion.shared.error.BusinessException;

/** Pure rules of groups and choices: selection range, price and units per sale, sold-out state. */
class OptionGroupRulesTest {

    @Test
    @DisplayName("Una sola opción siempre queda con mínimo y máximo 1, aunque el cliente mande otra cosa")
    void singleChoiceIsNormalized() {
        assertThat(OptionGroupService.normalize(true, false, 0, 5)).isEqualTo(new Range(1, 1));
        assertThat(OptionGroupService.normalize(false, false, null, null)).isEqualTo(new Range(1, 1));
    }

    @Test
    @DisplayName("Varias opciones: mínimo 0 si es opcional, al menos 1 si es obligatorio; mínimo no supera el máximo")
    void multipleRange() {
        assertThat(OptionGroupService.normalize(false, true, null, 3)).isEqualTo(new Range(0, 3));
        assertThat(OptionGroupService.normalize(true, true, 0, 3)).isEqualTo(new Range(1, 3));
        assertThat(OptionGroupService.normalize(true, true, 2, 2)).isEqualTo(new Range(2, 2));
        assertThatThrownBy(() -> OptionGroupService.normalize(false, true, 3, 2)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> OptionGroupService.normalize(false, true, 0, 0)).isInstanceOf(BusinessException.class);
        assertThat(OptionGroupService.normalize(false, true, 0, 20)).isEqualTo(new Range(0, 20));
        assertThatThrownBy(() -> OptionGroupService.normalize(false, true, 0, 21)).isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("El mínimo no puede superar las opciones activas cuando el grupo ya tiene opciones")
    void minimumAgainstChoices() {
        OptionGroupService.checkMinAgainstChoices(new Range(2, 3), 0);
        OptionGroupService.checkMinAgainstChoices(new Range(2, 3), 2);
        assertThatThrownBy(() -> OptionGroupService.checkMinAgainstChoices(new Range(3, 3), 2))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Nombre, recargo y unidades por venta se validan")
    void fieldValidation() {
        assertThat(OptionGroupService.cleanName("  Sabor ")).isEqualTo("Sabor");
        assertThatThrownBy(() -> OptionGroupService.cleanName(" ")).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> OptionGroupService.cleanName("x".repeat(61))).isInstanceOf(BusinessException.class);
        assertThat(OptionGroupService.checkPrice(0)).isZero();
        assertThatThrownBy(() -> OptionGroupService.checkPrice(-1)).isInstanceOf(BusinessException.class);
        assertThat(OptionGroupService.checkUnits(null)).isEqualByComparingTo("1");
        assertThat(OptionGroupService.checkUnits(new BigDecimal("0.25"))).isEqualByComparingTo("0.250");
        assertThatThrownBy(() -> OptionGroupService.checkUnits(BigDecimal.ZERO)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> OptionGroupService.checkUnits(new BigDecimal("0.0001"))).isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Agotada a mano, o ligada a inventario sin existencias suficientes (se recupera al reponer)")
    void soldOutRule() {
        BigDecimal one = BigDecimal.ONE;
        assertThat(OptionStock.soldOut(true, false, true, null, one)).isFalse();
        assertThat(OptionStock.soldOut(false, false, true, null, one)).isTrue();
        assertThat(OptionStock.soldOut(true, true, true, BigDecimal.ZERO, one)).isTrue();
        assertThat(OptionStock.soldOut(true, true, true, new BigDecimal("0.999"), one)).isTrue();
        assertThat(OptionStock.soldOut(true, true, true, one, one)).isFalse();
        assertThat(OptionStock.soldOut(true, true, false, new BigDecimal("50"), one)).isTrue();
        assertThat(OptionStock.soldOut(true, true, true, null, one)).isTrue();
    }
}
