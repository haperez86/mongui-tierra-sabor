package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Conversión exacta de lo que el usuario teclea (kg, lb, l, gramos reales...) a la unidad base entera del artículo.
 *
 * <p>Todo se calcula con {@link BigDecimal}: nunca con {@code double}, nunca se redondea y los rangos se validan
 * <b>antes</b> de multiplicar, así que ninguna cantidad desborda ni queda negativa. La libra comercial de Monguí vale
 * 500 g por defecto ({@code mongui.inventory.pound-grams}); cambiarla afecta solo a las cantidades nuevas, porque cada
 * movimiento guarda su cantidad base.
 */
@Component
public class UnitConversion {

    /** Dígitos enteros máximos de una cantidad tecleada: cabe en {@code numeric(14,3)}. */
    public static final int MAX_INTEGER_DIGITS = 11;
    public static final int MAX_DECIMALS = 3;

    public static final String OUT_OF_RANGE = "QUANTITY_OUT_OF_RANGE";
    public static final String NOT_EXACT = "QUANTITY_NOT_EXACT";
    public static final String UNIT_INCOMPATIBLE = "UNIT_INCOMPATIBLE";

    /** Una unidad de entrada con su factor a la unidad base, para mostrar la tabla en pantalla. */
    public record UnitInfo(InputUnit unit, UnitType unitType, long factor) {
    }

    private final long poundGrams;

    public UnitConversion(@Value("${mongui.inventory.pound-grams:500}") long poundGrams) {
        if (poundGrams < 1 || poundGrams > 1000) {
            throw new IllegalStateException("mongui.inventory.pound-grams debe estar entre 1 y 1000 (valor: " + poundGrams + ").");
        }
        this.poundGrams = poundGrams;
    }

    public long poundGrams() {
        return poundGrams;
    }

    public long factor(InputUnit unit) {
        return switch (unit) {
            case G, ML, UNIT -> 1L;
            case KG, L -> 1000L;
            case LB -> poundGrams;
        };
    }

    /** Todas las unidades de entrada con su factor. */
    public List<UnitInfo> units() {
        return java.util.Arrays.stream(InputUnit.values())
                .map(u -> new UnitInfo(u, u.unitType(), factor(u))).toList();
    }

    /**
     * Validación de forma, sin conocer el artículo: a lo sumo {@value #MAX_INTEGER_DIGITS} dígitos enteros y
     * {@value #MAX_DECIMALS} decimales. Se llama antes de bloquear nada.
     */
    public static void checkFormat(BigDecimal amount) {
        if (amount == null) {
            return;
        }
        if (amount.precision() - amount.scale() > MAX_INTEGER_DIGITS) {
            throw outOfRange("La cantidad es demasiado grande.");
        }
        if (amount.stripTrailingZeros().scale() > MAX_DECIMALS) {
            throw coded(NOT_EXACT, "La cantidad admite como máximo " + MAX_DECIMALS + " decimales.");
        }
    }

    /**
     * Convierte {@code amount} a la unidad base del artículo.
     *
     * @param unit unidad de entrada; nula = la cantidad ya está en la unidad base y debe ser entera (400 si no)
     * @param max tope de la cantidad en unidad base, inclusive
     * @param allowZero si 0 es válido (conteos y mínimos); si no, la cantidad debe ser mayor que 0
     */
    public long toBase(UnitType itemType, BigDecimal amount, InputUnit unit, long max, boolean allowZero) {
        checkFormat(amount);
        BigDecimal stripped = amount.stripTrailingZeros();
        BigDecimal base;
        if (unit == null) {
            if (stripped.scale() > 0) {
                throw new BusinessException(HttpStatus.BAD_REQUEST,
                        "Sin unidad, la cantidad debe ser un entero en la unidad base.");
            }
            base = stripped;
        } else {
            if (unit.unitType() != itemType) {
                throw coded(UNIT_INCOMPATIBLE, "La unidad " + unit.label() + " no es compatible con este artículo.");
            }
            if (itemType == UnitType.UNIT && stripped.scale() > 0) {
                throw coded(UNIT_INCOMPATIBLE,
                        "Un artículo en unidades no admite fracciones: usa gramos o mililitros para consumos parciales.");
            }
            base = amount.multiply(BigDecimal.valueOf(factor(unit))).stripTrailingZeros();
            if (base.scale() > 0) {
                throw coded(NOT_EXACT, "La cantidad no equivale a un número entero en la unidad base del artículo.");
            }
        }
        int sign = base.signum();
        if (sign < 0 || (sign == 0 && !allowZero)) {
            throw BusinessException.rule(allowZero
                    ? "La cantidad no puede ser negativa."
                    : "La cantidad debe ser mayor que 0.");
        }
        if (base.compareTo(BigDecimal.valueOf(max)) > 0) {
            throw outOfRange("La cantidad máxima permitida es " + max + " en la unidad base.");
        }
        return base.longValueExact();
    }

    /**
     * Número de presentaciones: entero mayor o igual que 1 y no mayor que {@code max / baseQuantity}. Solo con ese
     * tope validado se multiplica, con aritmética exacta.
     */
    public long presentationBase(BigDecimal packages, long baseQuantity, long max) {
        checkFormat(packages);
        BigDecimal stripped = packages.stripTrailingZeros();
        if (stripped.scale() > 0 || packages.signum() <= 0) {
            throw BusinessException.rule("El número de presentaciones debe ser un entero mayor o igual que 1.");
        }
        long allowed = max / baseQuantity;
        if (stripped.compareTo(BigDecimal.valueOf(allowed)) > 0) {
            throw outOfRange("Con esta presentación se admiten como máximo " + allowed + " por movimiento.");
        }
        return Math.multiplyExact(stripped.longValueExact(), baseQuantity);
    }

    /** Cantidad tecleada tal cual, sin ceros de más ni exponente: lo que se guarda como instantánea. */
    public static BigDecimal normalized(BigDecimal amount) {
        BigDecimal stripped = amount.stripTrailingZeros();
        return stripped.scale() < 0 ? stripped.setScale(0) : stripped;
    }

    /** Etiqueta de una unidad de entrada para un artículo: las unidades usan la etiqueta propia del artículo. */
    public static String label(InputUnit unit, String itemUnitLabel) {
        return unit == InputUnit.UNIT ? itemUnitLabel : unit.label();
    }

    /** Cantidad base legible: 50000 g como "50 kg", 3000 ml como "3 l", 6 como "6 botella". */
    public static String describe(UnitType unitType, String itemUnitLabel, long base) {
        return switch (unitType) {
            case GRAM -> base % 1000 == 0 ? (base / 1000) + " kg" : base + " g";
            case MILLILITER -> base % 1000 == 0 ? (base / 1000) + " l" : base + " ml";
            case UNIT -> base + " " + itemUnitLabel;
        };
    }

    public static BusinessException outOfRange(String message) {
        return coded(OUT_OF_RANGE, message);
    }

    public static BusinessException coded(String code, String message) {
        return BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, code, message);
    }
}
