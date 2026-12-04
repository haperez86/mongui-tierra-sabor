package co.mongui.gestion.inventory.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.shared.error.BusinessException;

/** Conversión de unidades y topes (R3, R4, R5, R17): pura, sin base de datos. */
class UnitConversionTest {

    private static final long MAX = 1_000_000L;
    private final UnitConversion conversion = new UnitConversion(500);

    private static BigDecimal d(String value) {
        return new BigDecimal(value);
    }

    private static void assertRejected(Runnable call, HttpStatus status, String code) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            if (code != null) {
                assertThat(e.getProperties()).containsEntry("code", code);
            }
        });
    }

    @Test
    void convertsEveryInputUnitExactly() {
        assertThat(conversion.toBase(UnitType.GRAM, d("2.5"), InputUnit.KG, MAX, false)).isEqualTo(2500);
        assertThat(conversion.toBase(UnitType.GRAM, d("3"), InputUnit.LB, MAX, false)).isEqualTo(1500);
        assertThat(conversion.toBase(UnitType.GRAM, d("750"), InputUnit.G, MAX, false)).isEqualTo(750);
        assertThat(conversion.toBase(UnitType.MILLILITER, d("1.5"), InputUnit.L, MAX, false)).isEqualTo(1500);
        assertThat(conversion.toBase(UnitType.UNIT, d("12"), InputUnit.UNIT, MAX, false)).isEqualTo(12);
    }

    @Test
    void poundFactorIsConfigurable() {
        assertThat(new UnitConversion(454).toBase(UnitType.GRAM, d("2"), InputUnit.LB, MAX, false)).isEqualTo(908);
    }

    @Test
    void poundFactorOutOfRangeFailsToStart() {
        assertThatThrownBy(() -> new UnitConversion(0)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new UnitConversion(1001)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void neverRoundsAFractionOfTheBaseUnit() {
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("0.0005"), InputUnit.KG, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.NOT_EXACT);
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("1.2345"), InputUnit.G, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.NOT_EXACT);
        // Pasan el formato (3 decimales como máximo) pero no equivalen a un entero en la unidad base.
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("0.5"), InputUnit.G, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.NOT_EXACT);
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("0.001"), InputUnit.LB, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.NOT_EXACT);
        assertRejected(() -> conversion.toBase(UnitType.MILLILITER, d("2.5"), InputUnit.ML, MAX, true),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.NOT_EXACT);
        // Y las que sí son exactas con decimales se aceptan.
        assertThat(conversion.toBase(UnitType.GRAM, d("0.002"), InputUnit.LB, MAX, false)).isEqualTo(1);
    }

    @Test
    void rejectsAUnitOfAnotherKind() {
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("1"), InputUnit.L, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.UNIT_INCOMPATIBLE);
        assertRejected(() -> conversion.toBase(UnitType.UNIT, d("1"), InputUnit.KG, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.UNIT_INCOMPATIBLE);
    }

    @Test
    void unitItemsAdmitNoFractions() {
        assertRejected(() -> conversion.toBase(UnitType.UNIT, d("1.5"), InputUnit.UNIT, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.UNIT_INCOMPATIBLE);
    }

    @Test
    void decimalWithoutUnitIsABadRequest() {
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("1.5"), null, MAX, false), HttpStatus.BAD_REQUEST, null);
        assertThat(conversion.toBase(UnitType.GRAM, d("1500"), null, MAX, false)).isEqualTo(1500);
        assertThat(conversion.toBase(UnitType.GRAM, d("1500.000"), null, MAX, false)).isEqualTo(1500);
    }

    @Test
    void zeroAndNegativeFollowTheAllowZeroFlag() {
        assertThat(conversion.toBase(UnitType.GRAM, d("0"), InputUnit.G, MAX, true)).isZero();
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("0"), InputUnit.G, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, null);
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("-1"), InputUnit.G, MAX, true),
                HttpStatus.UNPROCESSABLE_CONTENT, null);
    }

    @Test
    void capsAreInclusiveAndAcceptedBeforeAnyOverflow() {
        assertThat(conversion.toBase(UnitType.GRAM, d("1000"), InputUnit.KG, MAX, false)).isEqualTo(MAX);
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("1000.001"), InputUnit.KG, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.OUT_OF_RANGE);
        // Un valor que desbordaría un long al multiplicar se rechaza por rango, nunca por desbordamiento.
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("99999999999"), InputUnit.KG, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.OUT_OF_RANGE);
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("123456789012"), InputUnit.G, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.OUT_OF_RANGE);
    }

    @Test
    void formatLimitsDigitsAndDecimals() {
        UnitConversion.checkFormat(d("99999999999.999"));
        UnitConversion.checkFormat(null);
        assertRejected(() -> UnitConversion.checkFormat(d("100000000000")), HttpStatus.UNPROCESSABLE_CONTENT,
                UnitConversion.OUT_OF_RANGE);
        assertRejected(() -> UnitConversion.checkFormat(d("1.0001")), HttpStatus.UNPROCESSABLE_CONTENT,
                UnitConversion.NOT_EXACT);
        // Ceros a la derecha no cuentan como decimales.
        UnitConversion.checkFormat(d("1.5000"));
    }

    @Test
    void presentationCapIsFloorOfMaxOverBaseQuantity() {
        // base 50 000 g: tope 20 bultos por movimiento.
        assertThat(conversion.presentationBase(d("20"), 50_000, MAX)).isEqualTo(1_000_000);
        assertRejected(() -> conversion.presentationBase(d("21"), 50_000, MAX), HttpStatus.UNPROCESSABLE_CONTENT,
                UnitConversion.OUT_OF_RANGE);
        // base 1 000 000: un solo paquete.
        assertThat(conversion.presentationBase(d("1"), 1_000_000, MAX)).isEqualTo(1_000_000);
        assertRejected(() -> conversion.presentationBase(d("2"), 1_000_000, MAX), HttpStatus.UNPROCESSABLE_CONTENT,
                UnitConversion.OUT_OF_RANGE);
    }

    @Test
    void presentationCountMustBeAPositiveWholeNumber() {
        assertRejected(() -> conversion.presentationBase(d("1.5"), 100, MAX), HttpStatus.UNPROCESSABLE_CONTENT, null);
        assertRejected(() -> conversion.presentationBase(d("0"), 100, MAX), HttpStatus.UNPROCESSABLE_CONTENT, null);
        assertRejected(() -> conversion.presentationBase(d("-2"), 100, MAX), HttpStatus.UNPROCESSABLE_CONTENT, null);
        assertThat(conversion.presentationBase(d("3.000"), 100, MAX)).isEqualTo(300);
    }

    @Test
    void presentationCountHugeNeverOverflows() {
        assertRejected(() -> conversion.presentationBase(d("99999999999"), 1_000_000, MAX),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.OUT_OF_RANGE);
    }

    @Test
    void describesBaseQuantitiesReadably() {
        assertThat(UnitConversion.describe(UnitType.GRAM, "g", 50_000)).isEqualTo("50 kg");
        assertThat(UnitConversion.describe(UnitType.GRAM, "g", 1_250)).isEqualTo("1250 g");
        assertThat(UnitConversion.describe(UnitType.MILLILITER, "ml", 3_000)).isEqualTo("3 l");
        assertThat(UnitConversion.describe(UnitType.UNIT, "botella", 6)).isEqualTo("6 botella");
    }

    @Test
    void normalizedDropsTrailingZerosAndExponent() {
        assertThat(UnitConversion.normalized(d("2.500")).toPlainString()).isEqualTo("2.5");
        assertThat(UnitConversion.normalized(d("1E+3")).toPlainString()).isEqualTo("1000");
    }
}
