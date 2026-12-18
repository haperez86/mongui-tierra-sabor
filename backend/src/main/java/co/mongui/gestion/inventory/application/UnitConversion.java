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
 * Conversión exacta de lo que el usuario teclea (kg, lb, l, gramos reales...) a la unidad base del artículo (hasta 3 decimales).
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
     * Convierte {@code amount} a la unidad base del artículo, siempre exacta y con 3 decimales ({@code numeric(14,3)}).
     *
     * @param unit unidad de entrada; nula = la cantidad ya está en la unidad base (admite hasta 3 decimales)
     * @param max tope de la cantidad en unidad base, inclusive
     * @param allowZero si 0 es válido (conteos y mínimos); si no, la cantidad debe ser mayor que 0
     */
    public BigDecimal toBase(UnitType itemType, BigDecimal amount, InputUnit unit, long max, boolean allowZero) {
        checkFormat(amount);
        BigDecimal stripped = amount.stripTrailingZeros();
        BigDecimal base;
        if (unit == null) {
            if (itemType == UnitType.UNIT && stripped.scale() > 0) {
                throw coded(UNIT_INCOMPATIBLE,
                        "Un artículo en unidades no admite fracciones: usa gramos o mililitros para consumos parciales.");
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
            if (base.scale() > MAX_DECIMALS) {
                throw coded(NOT_EXACT, "La cantidad en la unidad base admite como máximo " + MAX_DECIMALS + " decimales.");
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
        return base.setScale(MAX_DECIMALS);
    }

    /**
     * Número de presentaciones: entero mayor o igual que 1 y no mayor que {@code max / baseQuantity}. Solo con ese
     * tope validado se multiplica, con aritmética exacta. El resultado es la cantidad base, con 3 decimales.
     */
    public BigDecimal presentationBase(BigDecimal packages, BigDecimal baseQuantity, long max) {
        checkFormat(packages);
        BigDecimal stripped = packages.stripTrailingZeros();
        if (stripped.scale() > 0 || packages.signum() <= 0) {
            throw BusinessException.rule("El número de presentaciones debe ser un entero mayor o igual que 1.");
        }
        BigDecimal allowed = BigDecimal.valueOf(max).divideToIntegralValue(baseQuantity);
        if (stripped.compareTo(allowed) > 0) {
            throw outOfRange("Con esta presentación se admiten como máximo " + format(allowed) + " por movimiento.");
        }
        return stripped.multiply(baseQuantity).setScale(MAX_DECIMALS);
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

    /** Cantidad base legible: 50000 g como "50 kg", 6,85 g como "6,85 g", 6 como "6 botella". */
    public static String describe(UnitType unitType, String itemUnitLabel, BigDecimal base) {
        BigDecimal thousand = BigDecimal.valueOf(1000);
        boolean whole = base.remainder(thousand).signum() == 0;
        return switch (unitType) {
            case GRAM -> whole ? format(base.divide(thousand)) + " kg" : format(base) + " g";
            case MILLILITER -> whole ? format(base.divide(thousand)) + " l" : format(base) + " ml";
            case UNIT -> format(base) + " " + itemUnitLabel;
        };
    }

    /** Cantidad sin ceros de más y con coma decimal (es-CO): 6.850 -> "6,85", 50000.000 -> "50000". */
    public static String format(BigDecimal amount) {
        return normalized(amount).toPlainString().replace('.', ',');
    }

    public static BusinessException outOfRange(String message) {
        return coded(OUT_OF_RANGE, message);
    }

    public static BusinessException coded(String code, String message) {
        return BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, code, message);
    }
}
