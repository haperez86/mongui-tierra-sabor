package co.mongui.gestion.payments.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import jakarta.validation.Validation;
import tools.jackson.databind.json.JsonMapper;

/**
 * La identidad del cuerpo de un cobro. {@code IdempotencyService} hace el hash de operación + alcance + el JSON de este
 * cuerpo, así que dos cuerpos con otro efectivo recibido no pueden compartir identidad (el reintento con otro valor da 422).
 */
class PaymentRequestsTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final jakarta.validation.Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    private static PaymentRequests.Pay pay(Long received) {
        return new PaymentRequests.Pay(2L, List.of(new PaymentRequests.Line("CASH", 39_500L, null, received)), null);
    }

    @Test
    @DisplayName("el efectivo recibido forma parte de la identidad del cuerpo: 100.000, 50.000 y ausente son cuerpos distintos")
    void cashReceivedIsPartOfTheRequestIdentity() {
        String a = JSON.writeValueAsString(pay(100_000L));
        String b = JSON.writeValueAsString(pay(50_000L));
        String none = JSON.writeValueAsString(pay(null));
        assertThat(a).isNotEqualTo(b).isNotEqualTo(none);
        assertThat(b).isNotEqualTo(none);
        assertThat(JSON.writeValueAsString(pay(100_000L))).isEqualTo(a); // el mismo cuerpo conserva su identidad
    }

    @Test
    @DisplayName("el efectivo recibido, si viene, es de 1 en adelante y no excede el máximo")
    void cashReceivedIsValidated() {
        assertThat(VALIDATOR.validate(pay(null))).isEmpty();
        assertThat(VALIDATOR.validate(pay(100_000L))).isEmpty();
        assertThat(VALIDATOR.validate(pay(0L))).isNotEmpty();
        assertThat(VALIDATOR.validate(pay(-5L))).isNotEmpty();
        assertThat(VALIDATOR.validate(pay(PaymentRequests.AMOUNT_MAX + 1))).isNotEmpty();
    }

    /** El cuerpo del cobro tal como existía antes de {@code cashReceivedAmount} (V13): lo que quedó hasheado en claves en vuelo. */
    private record OldLine(String method, Long amount, String reference) {
    }

    private record OldPay(Long expectedVersion, List<OldLine> lines) {
    }

    @Test
    @DisplayName("compatibilidad: un cobro iniciado antes del cambio (sin cashReceivedAmount) se reintenta con la MISMA identidad, en efectivo y en digitales")
    void aRequestWithoutCashReceivedHasTheIdentityItHadBefore() {
        var oldBody = new OldPay(2L, List.of(new OldLine("CASH", 20_000L, null), new OldLine("NEQUI", 25_000L, "NQ123456")));
        var sameBodyNow = new PaymentRequests.Pay(2L, List.of(new PaymentRequests.Line("CASH", 20_000L, null, null),
                new PaymentRequests.Line("NEQUI", 25_000L, "NQ123456", null)), null);
        assertThat(JSON.writeValueAsString(sameBodyNow)).isEqualTo(JSON.writeValueAsString(oldBody));
    }

    @Test
    @DisplayName("un cobro nuevo con efectivo recibido NO comparte identidad con el antiguo ni con otro valor: la misma clave con otro recibido se rechaza")
    void aNewRequestWithCashReceivedHasItsOwnIdentity() {
        var oldBody = JSON.writeValueAsString(new OldPay(2L, List.of(new OldLine("CASH", 39_500L, null))));
        String hundred = JSON.writeValueAsString(pay(100_000L));
        String fifty = JSON.writeValueAsString(pay(50_000L));
        assertThat(hundred).contains("\"cashReceivedAmount\":100000").isNotEqualTo(oldBody);
        assertThat(hundred).isNotEqualTo(fifty);
        assertThat(JSON.writeValueAsString(pay(100_000L))).isEqualTo(hundred);
    }
}
