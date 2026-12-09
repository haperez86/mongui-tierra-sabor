package co.mongui.gestion.payments.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.payments.application.PaymentReceiptService;
import co.mongui.gestion.payments.application.PaymentReceiptService.StoredReceipt;
import co.mongui.gestion.payments.domain.Payment;
import co.mongui.gestion.payments.domain.PaymentLine;
import tools.jackson.databind.json.JsonMapper;

/** Lo que el comprobante y la respuesta del cobro transmiten por línea (F4): medio, valor y su referencia, sin mezclarlas. */
class PaymentReceiptResponseTest {

    private static final Instant NOW = Instant.parse("2026-12-06T15:00:00Z");
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static Payment combined() {
        Payment payment = new Payment(10L, 150_000, "k", 3L, NOW, 7L, List.of(new PaymentLine("NEQUI", 60_000, "NQ123456"),
                new PaymentLine("DAVIPLATA", 40_000, "DV987654"), new PaymentLine("CASH", 50_000)));
        ReflectionTestUtils.setField(payment, "id", 55L);
        return payment;
    }

    @Test
    @DisplayName("F4 el comprobante serializado lleva la referencia de cada línea y omite la del efectivo")
    void receiptWire() {
        var stored = new StoredReceipt(combined(), 1042, 6,
                Map.of("NEQUI", "Nequi", "DAVIPLATA", "Daviplata", "CASH", "Efectivo"));
        String json = JSON.writeValueAsString(PaymentReceiptResponse.from(stored));
        assertThat(json).contains("\"ticketNumber\":1042", "\"tableNumber\":6", "\"total\":150000");
        assertThat(json).contains("{\"method\":\"NEQUI\",\"methodName\":\"Nequi\",\"amount\":60000,\"reference\":\"NQ123456\"}");
        assertThat(json).contains("{\"method\":\"DAVIPLATA\",\"methodName\":\"Daviplata\",\"amount\":40000,\"reference\":\"DV987654\"}");
        assertThat(json).contains("{\"method\":\"CASH\",\"methodName\":\"Efectivo\",\"amount\":50000}");
    }

    @Test
    @DisplayName("F4 un medio desconocido se muestra con su código en lugar de fallar")
    void unknownMethodNameFallsBackToTheCode() {
        var stored = new StoredReceipt(combined(), 1, 1, Map.of());
        assertThat(PaymentReceiptResponse.from(stored).lines()).extracting(PaymentReceiptResponse.Line::methodName)
                .containsExactly("NEQUI", "DAVIPLATA", "CASH");
    }

    @Test
    @DisplayName("F4 la respuesta del cobro también devuelve la referencia de cada línea")
    void paymentResponseWire() {
        Payment payment = combined();
        var account = new co.mongui.gestion.accounts.domain.Account(4L, 1042L, 2L, NOW);
        ReflectionTestUtils.setField(account, "id", 10L);
        String json = JSON.writeValueAsString(PaymentResponse.from(new co.mongui.gestion.payments.application.PaymentService.Receipt(payment, account)));
        assertThat(json).contains("\"reference\":\"NQ123456\"", "\"reference\":\"DV987654\"");
        assertThat(json.split("\"reference\"", -1)).hasSize(3);
    }

    @Test
    @DisplayName("Comprobante: en efectivo lleva lo recibido y el cambio (derivado); los digitales y los pagos históricos no")
    void cashReceivedAndChangeOnTheWire() {
        Payment payment = new Payment(10L, 139_500, "k", 3L, NOW, 7L, List.of(new PaymentLine("NEQUI", 100_000, "NQ1"),
                new PaymentLine("CASH", 39_500, null, 100_000L)));
        ReflectionTestUtils.setField(payment, "id", 56L);
        var stored = new StoredReceipt(payment, 7, 2, Map.of("NEQUI", "Nequi", "CASH", "Efectivo"));
        String json = JSON.writeValueAsString(PaymentReceiptResponse.from(stored));
        assertThat(json).contains("{\"method\":\"NEQUI\",\"methodName\":\"Nequi\",\"amount\":100000,\"reference\":\"NQ1\"}");
        assertThat(json).contains("{\"method\":\"CASH\",\"methodName\":\"Efectivo\",\"amount\":39500,\"cashReceivedAmount\":100000,\"cashChange\":60500}");
    }

    @Test
    @DisplayName("Un pago histórico (sin efectivo recibido guardado) no muestra recibido ni cambio inventados")
    void historicalPaymentHasNoCashReceived() {
        var stored = new StoredReceipt(combined(), 1, 1, Map.of("CASH", "Efectivo"));
        String json = JSON.writeValueAsString(PaymentReceiptResponse.from(stored));
        assertThat(json).doesNotContain("cashReceivedAmount").doesNotContain("cashChange");
        assertThat(new PaymentLine("CASH", 50_000).getCashChange()).isNull();
    }

    @Test
    @DisplayName("La respuesta inmediata del cobro también lleva recibido y cambio del efectivo")
    void paymentResponseCarriesCashReceived() {
        Payment payment = new Payment(10L, 39_500, "k", 3L, NOW, 7L, List.of(new PaymentLine("CASH", 39_500, null, 100_000L)));
        var account = new co.mongui.gestion.accounts.domain.Account(4L, 1042L, 2L, NOW);
        ReflectionTestUtils.setField(account, "id", 10L);
        String json = JSON.writeValueAsString(PaymentResponse.from(new co.mongui.gestion.payments.application.PaymentService.Receipt(payment, account)));
        assertThat(json).contains("\"cashReceivedAmount\":100000", "\"cashChange\":60500", "\"total\":39500");
    }
}
