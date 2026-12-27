package co.mongui.gestion.payments.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.cash.application.StaleShiftPolicy;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.payments.domain.Payment;
import co.mongui.gestion.payments.domain.PaymentMethod;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Reglas del cobro (E7-2 a E7-4) sin base de datos: los repositorios son dobles. Esto NO prueba la concurrencia real
 * (el bloqueo de la fila, el índice único): eso necesita una base de datos.
 */
class PaymentServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-06T15:00:00Z");
    private static final long ACCOUNT_ID = 10L;
    private static final long CASHIER = 3L;
    private static final String KEY = "key-1";
    private static final long CASH_SESSION = 7L;

    private AccountRepository accounts;
    private CommandItemRepository items;
    private PaymentMethodRepository methods;
    private PaymentRepository payments;
    private CashSessionRepository cashSessions;
    private Account account;
    private PaymentService service;

    @BeforeEach
    void setUp() {
        accounts = mock(AccountRepository.class);
        items = mock(CommandItemRepository.class);
        methods = mock(PaymentMethodRepository.class);
        payments = mock(PaymentRepository.class);
        cashSessions = mock(CashSessionRepository.class);
        service = new PaymentService(accounts, items, methods, payments, cashSessions,
                new StaleShiftPolicy(Clock.fixed(NOW, ZoneOffset.UTC), ZoneId.of("America/Bogota"), "04:00"),
                Clock.fixed(NOW, ZoneOffset.UTC), true);
        CashSession cash = CashSession.open(100_000, CASHIER, NOW.minusSeconds(7200));
        ReflectionTestUtils.setField(cash, "id", CASH_SESSION);
        when(cashSessions.lockOpen()).thenReturn(Optional.of(cash));
        account = new Account(4L, 1L, 2L, NOW.minusSeconds(3600));
        ReflectionTestUtils.setField(account, "id", ACCOUNT_ID);
        account.requestClose(); // version 2
        when(accounts.lockById(ACCOUNT_ID)).thenReturn(Optional.of(account));
        when(methods.findByCodeIn(any())).thenAnswer(inv -> {
            java.util.Collection<String> codes = inv.getArgument(0);
            return List.of(new PaymentMethod("CASH", "Efectivo", true, true, 1),
                    new PaymentMethod("NEQUI", "Nequi", true, false, 2),
                    new PaymentMethod("DAVIPLATA", "Daviplata", true, false, 3),
                    new PaymentMethod("TRANSFER", "Transferencia", true, false, 4),
                    new PaymentMethod("CARD", "Tarjeta", true, false, 5),
                    new PaymentMethod("OLD", "Antiguo", false, false, 9)).stream()
                    .filter(m -> codes.contains(m.getCode())).toList();
        });
        when(payments.saveAndFlush(any(Payment.class))).thenAnswer(inv -> {
            Payment p = inv.getArgument(0);
            ReflectionTestUtils.setField(p, "id", 55L);
            return p;
        });
        withItems(item(ItemStatus.DELIVERED, 20000, 1), item(ItemStatus.DELIVERED, 12500, 2),
                item(ItemStatus.CANCELLED, 99999, 1)); // total cobrable 45.000
    }

    private static CommandItem item(ItemStatus status, long price, int quantity) {
        CommandItem item = new CommandItem(7L, ACCOUNT_ID, 5L, "Plato", price, quantity, null, true, NOW);
        if (status != ItemStatus.PENDING && status != ItemStatus.CANCELLED) {
            item.startPreparation();
        }
        if (status == ItemStatus.READY || status == ItemStatus.DELIVERED) {
            item.markReady(NOW.minusSeconds(60));
        }
        if (status == ItemStatus.DELIVERED) {
            item.markDelivered(NOW.minusSeconds(30));
        }
        if (status == ItemStatus.CANCELLED) {
            item.cancel(NOW.minusSeconds(30), 1L);
        }
        return item;
    }

    private void withItems(CommandItem... all) {
        when(items.findByAccountIdOrderByIdAsc(ACCOUNT_ID)).thenReturn(List.of(all));
    }

    private static List<PaymentService.Line> lines(Object... pairs) {
        var list = new java.util.ArrayList<PaymentService.Line>();
        for (int i = 0; i < pairs.length; i += 2) {
            list.add(new PaymentService.Line((String) pairs[i], ((Number) pairs[i + 1]).longValue()));
        }
        return list;
    }

    private PaymentService.Receipt pay(long expectedVersion, List<PaymentService.Line> lines) {
        return service.pay(ACCOUNT_ID, CASHIER, KEY, expectedVersion, lines);
    }

    private void assertRejected(long expectedVersion, List<PaymentService.Line> lines, HttpStatus status, String code) {
        assertThatThrownBy(() -> pay(expectedVersion, lines)).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            if (code != null) {
                assertThat(e.getProperties()).containsEntry("code", code);
            }
        });
        verify(payments, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("S2 CA-13 Σ pagos = total: guarda el pago con sus líneas y cierra la cuenta con la versión siguiente")
    void closesTheAccount() {
        PaymentService.Receipt receipt = pay(2, List.of(new PaymentService.Line("CASH", 20000), new PaymentService.Line("NEQUI", 25000, "NQ123456")));

        assertThat(account.getStatus()).isEqualTo(AccountStatus.CLOSED);
        assertThat(account.getClosedAt()).isEqualTo(NOW);
        assertThat(account.getVersion()).isEqualTo(3);
        ArgumentCaptor<Payment> saved = ArgumentCaptor.forClass(Payment.class);
        verify(payments).saveAndFlush(saved.capture());
        Payment payment = saved.getValue();
        assertThat(payment.getAccountId()).isEqualTo(ACCOUNT_ID);
        assertThat(payment.getTotal()).isEqualTo(45000);
        assertThat(payment.getCashierId()).isEqualTo(CASHIER);
        assertThat(payment.getIdempotencyKey()).isEqualTo(KEY);
        assertThat(payment.getPaidAt()).isEqualTo(NOW);
        assertThat(payment.getCashSessionId()).isEqualTo(CASH_SESSION);
        assertThat(payment.getLines()).extracting("methodCode", "amount").containsExactly(
                org.assertj.core.groups.Tuple.tuple("CASH", 20000L), org.assertj.core.groups.Tuple.tuple("NEQUI", 25000L));
        assertThat(receipt.payment().getId()).isEqualTo(55L);
        assertThat(receipt.account()).isSameAs(account);
    }

    @Test
    @DisplayName("E8 sin caja abierta no se cobra: 403 CASH_CLOSED y la cuenta sigue por cobrar")
    void cashClosed() {
        when(cashSessions.lockOpen()).thenReturn(Optional.empty());
        assertRejected(2, lines("CASH", 45000), HttpStatus.FORBIDDEN, "CASH_CLOSED");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
    }

    @Test
    @DisplayName("RN-18 turno de una jornada anterior: 409 CASH_CLOSE_REQUIRED antes que la versión, y la cuenta sigue por cobrar")
    void staleShift() {
        when(cashSessions.lockOpen()).thenReturn(Optional.of(CashSession.open(0, CASHIER, NOW.minus(1, ChronoUnit.DAYS))));
        assertRejected(1, lines("CASH", 45000), HttpStatus.CONFLICT, "CASH_CLOSE_REQUIRED");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
        var order = org.mockito.Mockito.inOrder(accounts, cashSessions);
        order.verify(accounts).lockById(ACCOUNT_ID);
        order.verify(cashSessions).lockOpen();
    }

    @Test
    @DisplayName("S2 una cuenta sin platos cobrables (total 0) se cierra sin líneas")
    void zeroTotalClosesWithoutLines() {
        withItems(item(ItemStatus.CANCELLED, 5000, 1));
        pay(2, List.of());
        assertThat(account.getStatus()).isEqualTo(AccountStatus.CLOSED);
        ArgumentCaptor<Payment> saved = ArgumentCaptor.forClass(Payment.class);
        verify(payments).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getTotal()).isZero();
        assertThat(saved.getValue().getLines()).isEmpty();
    }

    @Test
    @DisplayName("S2 con total 0 una línea de pago no cuadra: PAYMENT_MISMATCH")
    void zeroTotalWithALine() {
        withItems();
        assertRejected(2, lines("CASH", 1000), HttpStatus.CONFLICT, "PAYMENT_MISMATCH");
    }

    @Test
    @DisplayName("S2 Σ distinta del total (de menos o de más): 409 PAYMENT_MISMATCH y nada se guarda")
    void mismatch() {
        assertRejected(2, lines("CASH", 44999), HttpStatus.CONFLICT, "PAYMENT_MISMATCH");
        assertRejected(2, List.of(new PaymentService.Line("CASH", 20000), new PaymentService.Line("NEQUI", 25001, "NQ123456")),
                HttpStatus.CONFLICT, "PAYMENT_MISMATCH");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
    }

    @Test
    @DisplayName("S3 CA-12 la cuenta cambió desde que el cajero la cargó: 409 STALE_ACCOUNT y la cuenta queda como estaba")
    void staleVersion() {
        assertRejected(1, lines("CASH", 45000), HttpStatus.CONFLICT, "STALE_ACCOUNT");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
    }

    @Test
    @DisplayName("D-E7-2 una cuenta OPEN no se cobra: 409 CLOSE_NOT_REQUESTED")
    void openAccountIsNotCharged() {
        account.reopen(); // OPEN, version 3
        assertRejected(3, lines("CASH", 45000), HttpStatus.CONFLICT, "CLOSE_NOT_REQUESTED");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.OPEN);
    }

    @Test
    @DisplayName("S3 una cuenta ya cerrada no se cobra otra vez: 409 ACCOUNT_NOT_OPEN")
    void closedAccountIsNotChargedAgain() {
        account.close(NOW.minusSeconds(5));
        assertRejected(3, lines("CASH", 45000), HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN");
        assertThat(account.getClosedAt()).isEqualTo(NOW.minusSeconds(5));
    }

    @ParameterizedTest
    @EnumSource(value = ItemStatus.class, names = { "PENDING", "IN_PREPARATION", "READY" })
    @DisplayName("D-E7-3 un plato sin entregar impide el cobro: 409 UNDELIVERED_ITEMS, la cuenta sigue por cobrar")
    void undeliveredItemBlocksThePayment(ItemStatus status) {
        withItems(item(ItemStatus.DELIVERED, 20000, 1), item(status, 25000, 1));
        assertRejected(2, lines("CASH", 45000), HttpStatus.CONFLICT, "UNDELIVERED_ITEMS");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
    }

    @Test
    @DisplayName("D-E7-3 los platos entregados y cancelados no impiden el cobro")
    void deliveredAndCancelledDoNotBlock() {
        pay(2, lines("CASH", 45000));
        assertThat(account.getStatus()).isEqualTo(AccountStatus.CLOSED);
    }

    @Test
    @DisplayName("D-E7-8 un medio repetido en las líneas es 400 y nada se guarda")
    void repeatedMethod() {
        assertRejected(2, lines("CASH", 20000, "CASH", 25000), HttpStatus.BAD_REQUEST, null);
    }

    @Test
    @DisplayName("D-E7-8 un monto menor que 1 es 400")
    void amountBelowOne() {
        assertRejected(2, lines("CASH", 0, "NEQUI", 45000), HttpStatus.BAD_REQUEST, null);
        assertRejected(2, lines("CASH", -5, "NEQUI", 45005), HttpStatus.BAD_REQUEST, null);
    }

    @Test
    @DisplayName("D-E7-8 un medio inexistente o inactivo es 422 PAYMENT_METHOD_INVALID")
    void invalidMethod() {
        assertRejected(2, lines("BITCOIN", 45000), HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_METHOD_INVALID");
        assertRejected(2, lines("OLD", 45000), HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_METHOD_INVALID");
    }

    @Test
    @DisplayName("una cuenta que no existe es 404")
    void accountNotFound() {
        when(accounts.lockById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.pay(99L, CASHIER, KEY, 2, lines("CASH", 1)))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    @Test
    @DisplayName("una clave de idempotencia ya usada en otro pago es 422; UNIQUE(account_id) ya no existe (abonos)")
    void reusedKeyIsRejected() {
        when(payments.saveAndFlush(any(Payment.class)))
                .thenThrow(new DataIntegrityViolationException("uq_payment_idempotency_key"));
        assertThatThrownBy(() -> pay(2, lines("CASH", 45000))).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
            assertThat(e.getProperties()).containsEntry("code", "IDEMPOTENCY_KEY_REUSED");
        });
    }

    // ---- Referencia de transacción por línea (docs/14 §5, decisión 5)

    private static PaymentService.Line line(String method, long amount, String reference) {
        return new PaymentService.Line(method, amount, reference);
    }

    private List<org.assertj.core.groups.Tuple> savedLines() {
        ArgumentCaptor<Payment> saved = ArgumentCaptor.forClass(Payment.class);
        verify(payments).saveAndFlush(saved.capture());
        return saved.getValue().getLines().stream()
                .map(l -> org.assertj.core.groups.Tuple.tuple(l.getMethodCode(), l.getAmount(), l.getReference())).toList();
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = { "NEQUI", "DAVIPLATA", "TRANSFER" })
    @DisplayName("F4 Nequi, Daviplata y transferencia exigen referencia: sin ella 422 PAYMENT_REFERENCE_REQUIRED y nada se guarda")
    void digitalMethodsRequireAReference(String method) {
        assertRejected(2, List.of(line(method, 45000, null)), HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_REFERENCE_REQUIRED");
        assertRejected(2, List.of(line(method, 45000, "")), HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_REFERENCE_REQUIRED");
        assertRejected(2, List.of(line(method, 45000, "   ")), HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_REFERENCE_REQUIRED");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        verify(payments, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("F4 el mensaje de la referencia faltante nombra el medio")
    void missingReferenceNamesTheMethod() {
        assertThatThrownBy(() -> pay(2, List.of(line("DAVIPLATA", 45000, null))))
                .hasMessageContaining("Daviplata");
    }

    @Test
    @DisplayName("F4 la tarjeta admite referencia opcional: con ella se guarda, sin ella queda nula")
    void cardReferenceIsOptional() {
        pay(2, List.of(line("CARD", 45000, "AP-998877")));
        assertThat(savedLines()).containsExactly(org.assertj.core.groups.Tuple.tuple("CARD", 45000L, "AP-998877"));
    }

    @Test
    @DisplayName("F4 tarjeta sin referencia es válida y no guarda nada en la referencia")
    void cardWithoutReference() {
        pay(2, List.of(line("CARD", 45000, null)));
        assertThat(savedLines()).containsExactly(org.assertj.core.groups.Tuple.tuple("CARD", 45000L, null));
    }

    @Test
    @DisplayName("F4 el efectivo sin referencia se guarda con la referencia nula")
    void cashHasNoReference() {
        pay(2, List.of(line("CASH", 45000, null)));
        assertThat(savedLines()).containsExactly(org.assertj.core.groups.Tuple.tuple("CASH", 45000L, null));
    }

    @Test
    @DisplayName("F4 el efectivo con referencia se rechaza: 422 PAYMENT_REFERENCE_NOT_ALLOWED y nada se guarda")
    void cashWithAReferenceIsRejected() {
        assertRejected(2, List.of(line("CASH", 45000, "NQ1")), HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_REFERENCE_NOT_ALLOWED");
        verify(payments, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("F4 pago combinado Nequi + Daviplata + efectivo: cada línea guarda su propia referencia, sin compartirla")
    void combinedPaymentKeepsOneReferencePerLine() {
        withItems(item(ItemStatus.DELIVERED, 150000, 1));
        pay(2, List.of(line("NEQUI", 60000, "NQ123456"), line("DAVIPLATA", 40000, "DV987654"), line("CASH", 50000, null)));
        assertThat(savedLines()).containsExactly(org.assertj.core.groups.Tuple.tuple("NEQUI", 60000L, "NQ123456"),
                org.assertj.core.groups.Tuple.tuple("DAVIPLATA", 40000L, "DV987654"),
                org.assertj.core.groups.Tuple.tuple("CASH", 50000L, null));
    }

    @Test
    @DisplayName("F4 la referencia se recorta: ' NQ123 ' se guarda como 'NQ123'")
    void referenceIsTrimmed() {
        pay(2, List.of(line("TRANSFER", 45000, "  BC-2026-1  ")));
        assertThat(savedLines()).containsExactly(org.assertj.core.groups.Tuple.tuple("TRANSFER", 45000L, "BC-2026-1"));
    }

    @Test
    @DisplayName("F4 una referencia de más de 60 caracteres o con caracteres de control se rechaza 400")
    void invalidReferenceIsRejected() {
        assertRejected(2, List.of(line("NEQUI", 45000, "X".repeat(61))), HttpStatus.BAD_REQUEST, null);
        assertRejected(2, List.of(line("NEQUI", 45000, "NQ1\n2")), HttpStatus.BAD_REQUEST, null);
        pay(2, List.of(line("NEQUI", 45000, "X".repeat(60))));
        verify(payments).saveAndFlush(any());
    }

    @Test
    @DisplayName("F4 una línea inválida rechaza todo el pago: ni la cuenta se cierra ni se guarda ninguna línea")
    void oneInvalidLineRejectsTheWholePayment() {
        assertRejected(2, List.of(line("CASH", 20000, null), line("NEQUI", 25000, null)), HttpStatus.UNPROCESSABLE_CONTENT,
                "PAYMENT_REFERENCE_REQUIRED");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
        verify(payments, never()).saveAndFlush(any());
    }

    private static final org.assertj.core.groups.Tuple NONE = null;

    private List<org.assertj.core.groups.Tuple> savedCash() {
        ArgumentCaptor<Payment> saved = ArgumentCaptor.forClass(Payment.class);
        verify(payments).saveAndFlush(saved.capture());
        return saved.getValue().getLines().stream()
                .map(l -> org.assertj.core.groups.Tuple.tuple(l.getMethodCode(), l.getAmount(), l.getCashReceivedAmount(), l.getCashChange()))
                .toList();
    }

    @Test
    @DisplayName("Efectivo: $39.500 aplicados y $100.000 recibidos se guardan aparte; el pago y la cuenta cierran por $39.500; cambio 60.500")
    void cashReceivedAboveTheAppliedAmount() {
        withItems(item(ItemStatus.DELIVERED, 39500, 1));
        pay(2, List.of(new PaymentService.Line("CASH", 39500, null, 100_000L)));

        assertThat(savedCash()).containsExactly(org.assertj.core.groups.Tuple.tuple("CASH", 39500L, 100_000L, 60_500L));
        assertThat(account.getStatus()).isEqualTo(AccountStatus.CLOSED);
        ArgumentCaptor<Payment> saved = ArgumentCaptor.forClass(Payment.class);
        verify(payments).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getTotal()).isEqualTo(39500); // lo recibido nunca aumenta la venta
    }

    @Test
    @DisplayName("Efectivo exacto: sin valor explícito se asume recibido = aplicado y el cambio es 0")
    void exactCashAssumesReceivedEqualsApplied() {
        pay(2, List.of(new PaymentService.Line("CASH", 45000)));
        assertThat(savedCash()).containsExactly(org.assertj.core.groups.Tuple.tuple("CASH", 45000L, 45_000L, 0L));
    }

    @Test
    @DisplayName("Efectivo recibido explícito e igual al aplicado: cambio 0")
    void explicitExactCash() {
        pay(2, List.of(new PaymentService.Line("CASH", 45000, null, 45_000L)));
        assertThat(savedCash()).containsExactly(org.assertj.core.groups.Tuple.tuple("CASH", 45000L, 45_000L, 0L));
    }

    @Test
    @DisplayName("Pago combinado Nequi 30.000 + Daviplata 20.000 + efectivo 50.000 con 100.000 recibidos: cambio 50.000, digitales sin efectivo")
    void combinedPaymentWithChange() {
        withItems(item(ItemStatus.DELIVERED, 100000, 1));
        pay(2, List.of(line("NEQUI", 30000, "NQ123456"), line("DAVIPLATA", 20000, "DV987654"),
                new PaymentService.Line("CASH", 50000, null, 100_000L)));

        assertThat(savedCash()).containsExactly(org.assertj.core.groups.Tuple.tuple("NEQUI", 30000L, null, null),
                org.assertj.core.groups.Tuple.tuple("DAVIPLATA", 20000L, null, null),
                org.assertj.core.groups.Tuple.tuple("CASH", 50000L, 100_000L, 50_000L));
        assertThat(savedLines()).containsExactly(org.assertj.core.groups.Tuple.tuple("NEQUI", 30000L, "NQ123456"),
                org.assertj.core.groups.Tuple.tuple("DAVIPLATA", 20000L, "DV987654"), org.assertj.core.groups.Tuple.tuple("CASH", 50000L, null));
    }

    @Test
    @DisplayName("Efectivo recibido menor que el aplicado: 422 PAYMENT_CASH_RECEIVED_INSUFFICIENT y no se guarda ni se cierra nada")
    void cashReceivedBelowTheAppliedAmountIsRejected() {
        assertRejected(2, List.of(new PaymentService.Line("CASH", 45000, null, 44_999L)), HttpStatus.UNPROCESSABLE_CONTENT,
                "PAYMENT_CASH_RECEIVED_INSUFFICIENT");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = { "NEQUI", "DAVIPLATA", "TRANSFER", "CARD" })
    @DisplayName("Un medio digital no admite efectivo recibido: 422 PAYMENT_CASH_RECEIVED_NOT_ALLOWED")
    void digitalMethodsRejectCashReceived(String method) {
        assertRejected(2, List.of(new PaymentService.Line(method, 45000, "REF-1", 50_000L)), HttpStatus.UNPROCESSABLE_CONTENT,
                "PAYMENT_CASH_RECEIVED_NOT_ALLOWED");
    }

    @Test
    @DisplayName("Una línea de efectivo inválida rechaza todo el pago combinado")
    void invalidCashLineRejectsTheCombinedPayment() {
        assertRejected(2, List.of(line("NEQUI", 25000, "NQ1"), new PaymentService.Line("CASH", 20000, null, 10_000L)),
                HttpStatus.UNPROCESSABLE_CONTENT, "PAYMENT_CASH_RECEIVED_INSUFFICIENT");
    }
}
