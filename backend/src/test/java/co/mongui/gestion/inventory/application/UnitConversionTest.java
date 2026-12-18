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
        assertThat(conversion.toBase(UnitType.GRAM, d("2.5"), InputUnit.KG, MAX, false)).isEqualByComparingTo("2500");
        assertThat(conversion.toBase(UnitType.GRAM, d("3"), InputUnit.LB, MAX, false)).isEqualByComparingTo("1500");
        assertThat(conversion.toBase(UnitType.GRAM, d("750"), InputUnit.G, MAX, false)).isEqualByComparingTo("750");
        assertThat(conversion.toBase(UnitType.MILLILITER, d("1.5"), InputUnit.L, MAX, false)).isEqualByComparingTo("1500");
        assertThat(conversion.toBase(UnitType.UNIT, d("12"), InputUnit.UNIT, MAX, false)).isEqualByComparingTo("12");
    }

    @Test
    void poundFactorIsConfigurable() {
        assertThat(new UnitConversion(454).toBase(UnitType.GRAM, d("2"), InputUnit.LB, MAX, false)).isEqualByComparingTo("908");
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
        // Fracciones de la unidad base ya no se rechazan: se guardan exactas con hasta 3 decimales.
        assertThat(conversion.toBase(UnitType.GRAM, d("0.5"), InputUnit.G, MAX, false)).isEqualByComparingTo("0.5");
        assertThat(conversion.toBase(UnitType.GRAM, d("0.001"), InputUnit.LB, MAX, false)).isEqualByComparingTo("0.5");
        assertThat(conversion.toBase(UnitType.MILLILITER, d("2.5"), InputUnit.ML, MAX, true))
                .isEqualByComparingTo("2.5");
        assertThat(conversion.toBase(UnitType.GRAM, d("0.002"), InputUnit.LB, MAX, false)).isEqualByComparingTo("1");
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
    void decimalsWithoutUnitAreKeptExactlyInTheBaseUnit() {
        assertThat(conversion.toBase(UnitType.GRAM, d("1.5"), null, MAX, false)).isEqualByComparingTo("1.5");
        assertThat(conversion.toBase(UnitType.GRAM, d("1500.000"), null, MAX, false)).isEqualByComparingTo("1500");
        assertRejected(() -> conversion.toBase(UnitType.UNIT, d("1.5"), null, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.UNIT_INCOMPATIBLE);
    }

    @Test
    void sixPointEightFiveGramsIsAccepted() {
        // The reported bug: 6.85 g was rejected. Both the dot and the already-normalised comma value arrive as 6.85.
        BigDecimal base = conversion.toBase(UnitType.GRAM, d("6.85"), InputUnit.G, MAX, false);
        assertThat(base).isEqualByComparingTo("6.85");
        assertThat(base.scale()).isEqualTo(3);
        assertThat(conversion.toBase(UnitType.GRAM, d("6.850"), InputUnit.G, MAX, false)).isEqualByComparingTo("6.85");
        assertThat(conversion.toBase(UnitType.GRAM, d("0.007"), InputUnit.KG, MAX, false)).isEqualByComparingTo("7");
        assertThat(UnitConversion.describe(UnitType.GRAM, "g", base)).isEqualTo("6,85 g");
    }

    @Test
    void moreThanThreeDecimalsAreRejectedNeverRounded() {
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("6.8512"), InputUnit.G, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.NOT_EXACT);
        assertRejected(() -> conversion.toBase(UnitType.GRAM, d("6.8512"), null, MAX, false),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.NOT_EXACT);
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
        assertThat(conversion.toBase(UnitType.GRAM, d("1000"), InputUnit.KG, MAX, false)).isEqualByComparingTo(BigDecimal.valueOf(MAX));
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
        assertThat(conversion.presentationBase(d("20"), d("50000"), MAX)).isEqualByComparingTo("1000000");
        assertRejected(() -> conversion.presentationBase(d("21"), d("50000"), MAX), HttpStatus.UNPROCESSABLE_CONTENT,
                UnitConversion.OUT_OF_RANGE);
        // base 1 000 000: un solo paquete.
        assertThat(conversion.presentationBase(d("1"), d("1000000"), MAX)).isEqualByComparingTo("1000000");
        assertRejected(() -> conversion.presentationBase(d("2"), d("1000000"), MAX), HttpStatus.UNPROCESSABLE_CONTENT,
                UnitConversion.OUT_OF_RANGE);
    }

    @Test
    void presentationCountMustBeAPositiveWholeNumber() {
        assertRejected(() -> conversion.presentationBase(d("1.5"), d("100"), MAX), HttpStatus.UNPROCESSABLE_CONTENT, null);
        assertRejected(() -> conversion.presentationBase(d("0"), d("100"), MAX), HttpStatus.UNPROCESSABLE_CONTENT, null);
        assertRejected(() -> conversion.presentationBase(d("-2"), d("100"), MAX), HttpStatus.UNPROCESSABLE_CONTENT, null);
        assertThat(conversion.presentationBase(d("3.000"), d("100"), MAX)).isEqualByComparingTo("300");
    }

    @Test
    void presentationCountHugeNeverOverflows() {
        assertRejected(() -> conversion.presentationBase(d("99999999999"), d("1000000"), MAX),
                HttpStatus.UNPROCESSABLE_CONTENT, UnitConversion.OUT_OF_RANGE);
    }

    @Test
    void describesBaseQuantitiesReadably() {
        assertThat(UnitConversion.describe(UnitType.GRAM, "g", d("50000"))).isEqualTo("50 kg");
        assertThat(UnitConversion.describe(UnitType.GRAM, "g", d("1250"))).isEqualTo("1250 g");
        assertThat(UnitConversion.describe(UnitType.MILLILITER, "ml", d("3000"))).isEqualTo("3 l");
        assertThat(UnitConversion.describe(UnitType.UNIT, "botella", d("6"))).isEqualTo("6 botella");
    }

    @Test
    void normalizedDropsTrailingZerosAndExponent() {
        assertThat(UnitConversion.normalized(d("2.500")).toPlainString()).isEqualTo("2.5");
        assertThat(UnitConversion.normalized(d("1E+3")).toPlainString()).isEqualTo("1000");
    }
}
