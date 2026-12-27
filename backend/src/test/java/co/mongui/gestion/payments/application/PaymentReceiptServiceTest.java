package co.mongui.gestion.payments.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.payments.domain.Payment;
import co.mongui.gestion.payments.domain.PaymentLine;
import co.mongui.gestion.payments.domain.PaymentMethod;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/** Comprobante de un pago ya guardado (F4): se lee solo lo persistido, con la referencia de cada línea. Sin base de datos. */
class PaymentReceiptServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-06T15:00:00Z");
    private PaymentRepository payments;
    private PaymentReceiptService service;

    @BeforeEach
    void setUp() {
        payments = mock(PaymentRepository.class);
        AccountRepository accounts = mock(AccountRepository.class);
        DiningTableRepository tables = mock(DiningTableRepository.class);
        PaymentMethodRepository methods = mock(PaymentMethodRepository.class);
        Account account = closed(1042L, NOW.minusSeconds(3600));
        when(accounts.findById(10L)).thenReturn(Optional.of(account));
        DiningTable table = mock(DiningTable.class);
        when(table.getNumber()).thenReturn(6);
        when(tables.findById(4L)).thenReturn(Optional.of(table));
        when(methods.findByCodeIn(any())).thenReturn(List.of(new PaymentMethod("CASH", "Efectivo", true, true, 1),
                new PaymentMethod("NEQUI", "Nequi", true, false, 2), new PaymentMethod("DAVIPLATA", "Daviplata", true, false, 3)));
        Payment payment = new Payment(10L, 150_000, "k", 3L, NOW, 7L, List.of(new PaymentLine("NEQUI", 60_000, "NQ123456"),
                new PaymentLine("DAVIPLATA", 40_000, "DV987654"), new PaymentLine("CASH", 50_000)));
        ReflectionTestUtils.setField(payment, "id", 55L);
        when(payments.findByAccountIdOrderByIdAsc(10L)).thenReturn(List.of(payment));
        service = new PaymentReceiptService(payments, accounts, tables, methods, mock(co.mongui.gestion.accounts.infrastructure.CommandItemRepository.class), mock(co.mongui.gestion.options.application.ItemOptionReader.class));
    }

    @Test
    @DisplayName("F4 el comprobante trae cuenta, mesa, fecha y, por línea, medio, valor y su propia referencia")
    void receiptCarriesEachLineWithItsReference() {
        var receipt = service.of(10L, 3L);
        assertThat(receipt.ticketNumber()).isEqualTo(1042);
        assertThat(receipt.tableNumber()).isEqualTo(6);
        assertThat(receipt.payment().getTotal()).isEqualTo(150_000);
        assertThat(receipt.payment().getPaidAt()).isEqualTo(NOW);
        assertThat(receipt.payment().getLines()).extracting("methodCode", "amount", "reference").containsExactly(
                org.assertj.core.groups.Tuple.tuple("NEQUI", 60_000L, "NQ123456"),
                org.assertj.core.groups.Tuple.tuple("DAVIPLATA", 40_000L, "DV987654"),
                org.assertj.core.groups.Tuple.tuple("CASH", 50_000L, null));
        assertThat(receipt.methodNames()).containsEntry("NEQUI", "Nequi").containsEntry("CASH", "Efectivo");
    }

    @Test
    @DisplayName("cualquier cajero reimprime un abono ajeno, pero no un pago completo ajeno")
    void anyCashierReprintsAPartialPayment() {
        Payment abono = new Payment(10L, 30_000, "a", 4L, NOW, 7L, List.of(new PaymentLine("CASH", 30_000)), 120_000);
        ReflectionTestUtils.setField(abono, "id", 60L);
        when(payments.findByAccountIdOrderByIdAsc(10L)).thenReturn(List.of(abono));
        when(payments.findById(60L)).thenReturn(Optional.of(abono));

        assertThat(service.ofPayment(10L, 60L, 3L, false).paidBefore()).isZero();

        Payment whole = new Payment(10L, 150_000, "w", 4L, NOW, 7L, List.of(new PaymentLine("CASH", 150_000)), 0);
        ReflectionTestUtils.setField(whole, "id", 61L);
        when(payments.findByAccountIdOrderByIdAsc(10L)).thenReturn(List.of(whole));
        when(payments.findById(61L)).thenReturn(Optional.of(whole));
        assertThatThrownBy(() -> service.ofPayment(10L, 61L, 3L, false)).isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("F4 un pago histórico sin referencias sigue consultándose")
    void historicalPaymentWithoutReferencesIsReadable() {
        Payment old = new Payment(11L, 20_000, "old", 3L, NOW, null, List.of(new PaymentLine("CASH", 20_000)));
        when(payments.findByAccountIdOrderByIdAsc(11L)).thenReturn(List.of(old));
        var accounts = mock(AccountRepository.class);
        when(accounts.findById(11L)).thenReturn(Optional.of(closed(900L, NOW)));
        var tables = mock(DiningTableRepository.class);
        DiningTable table = mock(DiningTable.class);
        when(table.getNumber()).thenReturn(1);
        when(tables.findById(4L)).thenReturn(Optional.of(table));
        var methods = mock(PaymentMethodRepository.class);
        when(methods.findByCodeIn(any())).thenReturn(List.of());
        var receipt = new PaymentReceiptService(payments, accounts, tables, methods, mock(co.mongui.gestion.accounts.infrastructure.CommandItemRepository.class), mock(co.mongui.gestion.options.application.ItemOptionReader.class)).of(11L, 3L);
        assertThat(receipt.payment().getLines().get(0).getReference()).isNull();
        assertThat(receipt.methodNames()).isEmpty();
    }

    @Test
    @DisplayName("F4 una cuenta sin pago registrado es 404")
    void noPaymentIsNotFound() {
        when(payments.findByAccountIdOrderByIdAsc(10L)).thenReturn(List.of());
        assertThatThrownBy(() -> service.of(10L, 3L)).isInstanceOfSatisfying(BusinessException.class,
                e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    @Test
    @DisplayName("Seguridad: el cajero A lee su comprobante, el B lee el suyo y el A no lee el del B (404 como cuenta sin pago)")
    void aCashierReadsOnlyHisOwnReceipt() {
        // cuenta 10: cobrada por el cajero 3 (setUp); cuenta 12: cobrada por el cajero 4
        Payment other = new Payment(12L, 30_000, "k2", 4L, NOW, 7L, List.of(new PaymentLine("CASH", 30_000)));
        when(payments.findByAccountIdOrderByIdAsc(12L)).thenReturn(List.of(other));
        var accounts = mock(AccountRepository.class);
        when(accounts.findById(10L)).thenReturn(Optional.of(closed(1042L, NOW)));
        when(accounts.findById(12L)).thenReturn(Optional.of(closed(1043L, NOW)));
        var tables = mock(DiningTableRepository.class);
        DiningTable table = mock(DiningTable.class);
        when(table.getNumber()).thenReturn(6);
        when(tables.findById(4L)).thenReturn(Optional.of(table));
        var methods = mock(PaymentMethodRepository.class);
        when(methods.findByCodeIn(any())).thenReturn(List.of());
        var both = new PaymentReceiptService(payments, accounts, tables, methods, mock(co.mongui.gestion.accounts.infrastructure.CommandItemRepository.class), mock(co.mongui.gestion.options.application.ItemOptionReader.class));

        assertThat(both.of(10L, 3L).payment().getTotal()).isEqualTo(150_000); // A: lo suyo
        assertThat(both.of(12L, 4L).payment().getTotal()).isEqualTo(30_000); // B: lo suyo
        for (long[] foreign : new long[][] { { 12L, 3L }, { 10L, 4L } }) {
            assertThatThrownBy(() -> both.of(foreign[0], foreign[1])).isInstanceOfSatisfying(BusinessException.class, e -> {
                assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
                assertThat(e.getMessage()).isEqualTo(PaymentReceiptService.NOT_PAID); // no revela que el pago existe
            });
        }
    }

    @Test
    @DisplayName("Seguridad: un pago histórico sin cajero no se atribuye a nadie: 404 para cualquier cajero")
    void paymentWithoutCashierIsNotAttributedToAnyone() {
        Payment legacy = new Payment(13L, 20_000, "legacy", null, NOW, null, List.of(new PaymentLine("CASH", 20_000)));
        when(payments.findByAccountIdOrderByIdAsc(13L)).thenReturn(List.of(legacy));
        var accounts = mock(AccountRepository.class);
        when(accounts.findById(13L)).thenReturn(Optional.of(closed(901L, NOW)));
        var tables = mock(DiningTableRepository.class);
        var s = new PaymentReceiptService(payments, accounts, tables, mock(PaymentMethodRepository.class), mock(co.mongui.gestion.accounts.infrastructure.CommandItemRepository.class), mock(co.mongui.gestion.options.application.ItemOptionReader.class));
        for (long cashier : new long[] { 0L, 3L, 5L }) {
            assertThatThrownBy(() -> s.of(13L, cashier)).isInstanceOfSatisfying(BusinessException.class,
                    e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
        }
    }

    private static Account closed(long ticket, Instant openedAt) {
        Account account = new Account(4L, ticket, 2L, openedAt);
        account.requestClose();
        account.close(NOW);
        return account;
    }
}
