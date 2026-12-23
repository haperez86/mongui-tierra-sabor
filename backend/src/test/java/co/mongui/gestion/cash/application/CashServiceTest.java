package co.mongui.gestion.cash.application;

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
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.cash.domain.CashCount;
import co.mongui.gestion.cash.domain.CashMovement;
import co.mongui.gestion.cash.domain.CashMovementType;
import co.mongui.gestion.cash.domain.CashResult;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.domain.CashSessionStatus;
import co.mongui.gestion.cash.infrastructure.CashCountRepository;
import co.mongui.gestion.cash.infrastructure.CashMethodReportRepository;
import co.mongui.gestion.cash.domain.CashMethodReport;
import co.mongui.gestion.payments.domain.PaymentMethod;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.cash.infrastructure.CashMovementRepository;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Reglas de la caja y el arqueo sin base de datos: los repositorios son dobles. Esto NO prueba el bloqueo del turno ni
 * el índice único de la base (una sola caja abierta): eso necesita PostgreSQL.
 */
class CashServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-06T15:00:00Z");
    private static final long CASHIER = 3L;

    private CashSessionRepository sessions;
    private CashMovementRepository movements;
    private CashCountRepository counts;
    private CashMethodReportRepository methodReports;
    private PaymentMethodRepository paymentMethods;
    private AppUserRepository users;
    private CashSession session;
    private CashService service;

    @BeforeEach
    void setUp() {
        sessions = mock(CashSessionRepository.class);
        movements = mock(CashMovementRepository.class);
        counts = mock(CashCountRepository.class);
        users = mock(AppUserRepository.class);
        methodReports = mock(CashMethodReportRepository.class);
        paymentMethods = mock(PaymentMethodRepository.class);
        when(paymentMethods.findAll()).thenReturn(List.of(method("CASH", "Efectivo", true, true, 1),
                method("NEQUI", "Nequi", true, false, 2), method("DAVIPLATA", "Daviplata", true, false, 3),
                method("CARD", "Tarjeta", false, false, 5)));
        when(paymentMethods.findByCodeIn(any())).thenAnswer(inv -> paymentMethods.findAll().stream()
                .filter(m -> ((java.util.Collection<?>) inv.getArgument(0)).contains(m.getCode())).toList());
        service = new CashService(sessions, movements, counts, methodReports, paymentMethods, users,
                new StaleShiftPolicy(Clock.fixed(NOW, ZoneOffset.UTC), ZoneId.of("America/Bogota"), "04:00"),
                Clock.fixed(NOW, ZoneOffset.UTC));
        session = CashSession.open(100_000, CASHIER, NOW.minusSeconds(3600));
        ReflectionTestUtils.setField(session, "id", 1L);
        when(sessions.lockOpen()).thenReturn(Optional.of(session));
        when(sessions.findOpen()).thenReturn(Optional.of(session));
        when(sessions.sumCashPayments(1L)).thenReturn(50_000L);
        when(movements.sumBySessionAndType(1L, CashMovementType.IN)).thenReturn(10_000L);
        when(movements.sumBySessionAndType(1L, CashMovementType.OUT)).thenReturn(5_000L);
        // esperado = 100.000 + 50.000 + 10.000 - 5.000 = 155.000
    }

    private static void assertRejected(Runnable call, HttpStatus status, String code) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            if (code != null) {
                assertThat(e.getProperties()).containsEntry("code", code);
            }
        });
    }

    private static PaymentMethod method(String code, String name, boolean active, boolean cash, int order) {
        return new PaymentMethod(code, name, active, cash, order);
    }

    private static List<CashService.MethodReportLine> reports(Object... pairs) {
        var list = new java.util.ArrayList<CashService.MethodReportLine>();
        for (int i = 0; i < pairs.length; i += 2) {
            list.add(new CashService.MethodReportLine((String) pairs[i], ((Number) pairs[i + 1]).longValue()));
        }
        return list;
    }

    private static List<CashService.CountLine> count(int... pairs) {
        var list = new java.util.ArrayList<CashService.CountLine>();
        for (int i = 0; i < pairs.length; i += 2) {
            list.add(new CashService.CountLine(pairs[i], pairs[i + 1]));
        }
        return list;
    }

    // ---- apertura

    @Test
    @DisplayName("abrir: guarda un turno OPEN con la base inicial y quien lo abre")
    void open() {
        when(sessions.findOpen()).thenReturn(Optional.empty());
        when(sessions.saveAndFlush(any(CashSession.class))).thenAnswer(inv -> {
            CashSession s = inv.getArgument(0);
            ReflectionTestUtils.setField(s, "id", 9L);
            return s;
        });
        CashService.Detail detail = service.open(80_000, CASHIER);
        ArgumentCaptor<CashSession> saved = ArgumentCaptor.forClass(CashSession.class);
        verify(sessions).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getStatus()).isEqualTo(CashSessionStatus.OPEN);
        assertThat(saved.getValue().getOpeningAmount()).isEqualTo(80_000);
        assertThat(saved.getValue().getOpenedBy()).isEqualTo(CASHIER);
        assertThat(saved.getValue().getOpenedAt()).isEqualTo(NOW);
        assertThat(detail.expectedCash()).isEqualTo(80_000);
    }

    @Test
    @DisplayName("abrir: la base 0 se admite; una base negativa es 400")
    void openingAmount() {
        when(sessions.findOpen()).thenReturn(Optional.empty());
        when(sessions.saveAndFlush(any(CashSession.class))).thenAnswer(inv -> inv.getArgument(0));
        service.open(0, CASHIER);
        assertRejected(() -> service.open(-1, CASHIER), HttpStatus.BAD_REQUEST, null);
    }

    @Test
    @DisplayName("abrir: con otra caja abierta es 409 CASH_ALREADY_OPEN (también si gana el índice único)")
    void alreadyOpen() {
        assertRejected(() -> service.open(1000, CASHIER), HttpStatus.CONFLICT, "CASH_ALREADY_OPEN");
        verify(sessions, never()).saveAndFlush(any());

        when(sessions.findOpen()).thenReturn(Optional.empty());
        when(sessions.saveAndFlush(any(CashSession.class))).thenThrow(new DataIntegrityViolationException("uk_cash_session_open"));
        assertRejected(() -> service.open(1000, CASHIER), HttpStatus.CONFLICT, "CASH_ALREADY_OPEN");
    }

    @Test
    @DisplayName("estado: el efectivo esperado es base + cobros en efectivo + ingresos - egresos")
    void currentExpected() {
        CashService.Detail detail = service.current().orElseThrow();
        assertThat(detail.cashSales()).isEqualTo(50_000);
        assertThat(detail.cashIn()).isEqualTo(10_000);
        assertThat(detail.cashOut()).isEqualTo(5_000);
        assertThat(detail.expectedCash()).isEqualTo(155_000);
        assertThat(detail.countedCash()).isNull();
        assertThat(detail.difference()).isNull();
        assertThat(detail.result()).isNull();
    }

    @Test
    @DisplayName("estado: sin caja abierta no hay turno")
    void currentWhenClosed() {
        when(sessions.findOpen()).thenReturn(Optional.empty());
        assertThat(service.current()).isEmpty();
    }

    // ---- movimientos

    @Test
    @DisplayName("movimiento: un ingreso con concepto se guarda sin comprobar el esperado")
    void movementIn() {
        when(movements.save(any(CashMovement.class))).thenAnswer(inv -> inv.getArgument(0));
        CashMovement m = service.addMovement(CashMovementType.IN, 20_000, "  Fondo extra ", CASHIER);
        assertThat(m.getType()).isEqualTo(CashMovementType.IN);
        assertThat(m.getAmount()).isEqualTo(20_000);
        assertThat(m.getReason()).isEqualTo("Fondo extra");
        assertThat(m.getUserId()).isEqualTo(CASHIER);
        assertThat(m.getCashSessionId()).isEqualTo(1L);
    }

    @Test
    @DisplayName("movimiento: una salida no puede superar el efectivo esperado, pero puede igualarlo")
    void movementOutLimit() {
        when(movements.save(any(CashMovement.class))).thenAnswer(inv -> inv.getArgument(0));
        service.addMovement(CashMovementType.OUT, 155_000, "Retiro", CASHIER);
        assertRejected(() -> service.addMovement(CashMovementType.OUT, 155_001, "Retiro", CASHIER),
                HttpStatus.UNPROCESSABLE_CONTENT, "OUT_ABOVE_EXPECTED");
    }

    @Test
    @DisplayName("movimiento: concepto vacío o de más de 120 caracteres y monto menor que 1 son 400")
    void movementValidation() {
        assertRejected(() -> service.addMovement(CashMovementType.IN, 1000, "  ", CASHIER), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.addMovement(CashMovementType.IN, 1000, null, CASHIER), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.addMovement(CashMovementType.IN, 1000, "x".repeat(121), CASHIER),
                HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.addMovement(CashMovementType.IN, 0, "Algo", CASHIER), HttpStatus.BAD_REQUEST, null);
        verify(movements, never()).save(any());
    }

    @Test
    @DisplayName("movimiento, conteo y cierre sin caja abierta: 409 CASH_NOT_OPEN")
    void noOpenSession() {
        when(sessions.lockOpen()).thenReturn(Optional.empty());
        assertRejected(() -> service.addMovement(CashMovementType.IN, 1000, "Algo", CASHIER), HttpStatus.CONFLICT,
                "CASH_NOT_OPEN");
        assertRejected(() -> service.saveCount(count(1000, 1), null, null), HttpStatus.CONFLICT, "CASH_NOT_OPEN");
        assertRejected(() -> service.close(CASHIER), HttpStatus.CONFLICT, "CASH_NOT_OPEN");
    }

    // ---- arqueo

    @Test
    @DisplayName("arqueo: cuenta por denominación, guarda las 11 y calcula contado, diferencia y resultado")
    void saveCount() {
        // 1×100.000 + 3×20.000 = 160.000 contra 155.000 esperados: sobrante de 5.000
        CashService.Detail detail = service.saveCount(count(100_000, 1, 20_000, 3), "  Billete extra ", null);

        ArgumentCaptor<List<CashCount>> saved = ArgumentCaptor.forClass(List.class);
        verify(counts).saveAll(saved.capture());
        assertThat(saved.getValue()).hasSize(CashService.DENOMINATIONS.size());
        assertThat(saved.getValue()).filteredOn(c -> c.getQuantity() > 0)
                .extracting(CashCount::getDenomination, CashCount::getQuantity)
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(100_000, 1),
                        org.assertj.core.groups.Tuple.tuple(20_000, 3));
        assertThat(detail.countedCash()).isEqualTo(160_000);
        assertThat(detail.expectedCash()).isEqualTo(155_000);
        assertThat(detail.difference()).isEqualTo(5_000);
        assertThat(detail.result()).isEqualTo(CashResult.SURPLUS);
        assertThat(detail.countStale()).isFalse();
        assertThat(session.getCountSavedAt()).isEqualTo(NOW);
        assertThat(session.getCountExpected()).isEqualTo(155_000);
        assertThat(session.getObservations()).isEqualTo("Billete extra");
    }

    @Test
    @DisplayName("arqueo: faltante y exacto")
    void shortageAndExact() {
        CashService.Detail shortage = service.saveCount(count(100_000, 1, 50_000, 1), null, null); // 150.000 contra 155.000
        assertThat(shortage.difference()).isEqualTo(-5_000);
        assertThat(shortage.result()).isEqualTo(CashResult.SHORTAGE);
        CashService.Detail exact = service.saveCount(count(100_000, 1, 50_000, 1, 5_000, 1), null, null); // 155.000
        assertThat(exact.difference()).isZero();
        assertThat(exact.result()).isEqualTo(CashResult.EXACT);
    }

    @Test
    @DisplayName("arqueo: reemplaza el conteo anterior en lugar de duplicar las filas")
    void saveCountReplaces() {
        CashCount old = new CashCount(1L, 20_000, 7);
        when(counts.findByCashSessionIdOrderByDenominationDesc(1L)).thenReturn(List.of(old));
        service.saveCount(count(20_000, 2), null, null);
        assertThat(old.getQuantity()).isEqualTo(2);
        ArgumentCaptor<List<CashCount>> saved = ArgumentCaptor.forClass(List.class);
        verify(counts).saveAll(saved.capture());
        assertThat(saved.getValue()).hasSize(CashService.DENOMINATIONS.size()).contains(old);
    }

    @Test
    @DisplayName("arqueo: denominación inválida, repetida, cantidad negativa y observaciones largas son 400")
    void saveCountValidation() {
        assertRejected(() -> service.saveCount(count(7_000, 1), null, null), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, 1, 1_000, 2), null, null), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, -1), null, null), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, 1), "x".repeat(501), null), HttpStatus.BAD_REQUEST, null);
        verify(counts, never()).saveAll(any());
        assertThat(session.getCountSavedAt()).isNull();
    }

    // ---- cierre

    @Test
    @DisplayName("cierre: sin conteo guardado es 409 COUNT_REQUIRED y la caja sigue abierta")
    void closeNeedsCount() {
        assertRejected(() -> service.close(CASHIER), HttpStatus.CONFLICT, "COUNT_REQUIRED");
        assertThat(session.getStatus()).isEqualTo(CashSessionStatus.OPEN);
    }

    private void countSaved(long expectedAtCount, CashCount... saved) {
        session.recordCount(null, NOW.minusSeconds(60), expectedAtCount);
        when(counts.findByCashSessionIdOrderByDenominationDesc(1L)).thenReturn(List.of(saved));
    }

    @Test
    @DisplayName("cierre: guarda esperado, contado y diferencia, y deja la caja CLOSED")
    void close() {
        countSaved(155_000, new CashCount(1L, 100_000, 1), new CashCount(1L, 50_000, 1), new CashCount(1L, 5_000, 2));

        CashService.Detail detail = service.close(CASHIER);

        assertThat(session.getStatus()).isEqualTo(CashSessionStatus.CLOSED);
        assertThat(session.getClosedBy()).isEqualTo(CASHIER);
        assertThat(session.getClosedAt()).isEqualTo(NOW);
        assertThat(session.getExpectedCash()).isEqualTo(155_000);
        assertThat(session.getCountedCash()).isEqualTo(160_000);
        assertThat(session.getDifference()).isEqualTo(5_000);
        assertThat(detail.result()).isEqualTo(CashResult.SURPLUS);
    }

    @Test
    @DisplayName("cierre: si el esperado cambió después del conteo (un cobro o un movimiento) es 409 COUNT_STALE")
    void closeStale() {
        countSaved(150_000, new CashCount(1L, 100_000, 1));
        assertRejected(() -> service.close(CASHIER), HttpStatus.CONFLICT, "COUNT_STALE");
        assertThat(session.getStatus()).isEqualTo(CashSessionStatus.OPEN);
    }

    @Test
    @DisplayName("cierre: las diferencias no bloquean, solo se registran")
    void closeWithShortage() {
        countSaved(155_000, new CashCount(1L, 100_000, 1));
        service.close(CASHIER);
        assertThat(session.getStatus()).isEqualTo(CashSessionStatus.CLOSED);
        assertThat(session.getDifference()).isEqualTo(-55_000);
    }

    // ---- detalle de un turno (historial, Fase 7C)

    @Test
    @DisplayName("detalle de un turno cerrado: esperado, contado y diferencia son los guardados al cerrar, con sus movimientos")
    void detailOfAClosedSessionUsesTheStoredFigures() {
        session.recordCount("Todo bien", NOW.minusSeconds(60), 155_000);
        session.close(CASHIER, NOW, 155_000, 150_000);
        when(sessions.findById(1L)).thenReturn(Optional.of(session));
        when(counts.findByCashSessionIdOrderByDenominationDesc(1L)).thenReturn(List.of());
        when(movements.findByCashSessionIdOrderByCreatedAtAscIdAsc(1L)).thenReturn(List.of());

        var detail = service.detailOf(1L);

        assertThat(detail.expectedCash()).isEqualTo(155_000);
        assertThat(detail.countedCash()).isEqualTo(150_000);
        assertThat(detail.difference()).isEqualTo(-5_000);
        assertThat(detail.result()).isEqualTo(co.mongui.gestion.cash.domain.CashResult.SHORTAGE);
        assertThat(detail.cashSales()).isEqualTo(50_000);
        assertThat(detail.countStale()).isFalse();
    }

    @Test
    @DisplayName("detalle de un turno que no existe: 404")
    void detailOfAnUnknownSession() {
        when(sessions.findById(99L)).thenReturn(Optional.empty());

        assertRejected(() -> service.detailOf(99L), HttpStatus.NOT_FOUND, null);
    }

    // ---- conciliación de medios electrónicos

    @Test
    @DisplayName("conciliación: las ventas Nequi/Daviplata NO se suman al efectivo esperado ni al contado")
    void electronicSalesNeverEnterTheCashDrawer() {
        when(sessions.sumElectronicPaymentsByMethod(1L)).thenReturn(List.<Object[]>of(
                new Object[] { "NEQUI", 30_000L }, new Object[] { "DAVIPLATA", 20_000L }));

        CashService.Detail detail = service.saveCount(count(100_000, 1, 50_000, 1, 5_000, 1), null, null);

        assertThat(detail.expectedCash()).isEqualTo(155_000); // la fórmula de efectivo no cambia
        assertThat(detail.countedCash()).isEqualTo(155_000);
        assertThat(detail.difference()).isZero();
        assertThat(detail.methods()).extracting(CashService.MethodReconciliation::code)
                .containsExactly("NEQUI", "DAVIPLATA"); // CASH es efectivo y CARD está inactivo sin ventas
        assertThat(detail.methods()).extracting(CashService.MethodReconciliation::sales).containsExactly(30_000L, 20_000L);
        assertThat(detail.methods()).allSatisfy(m -> assertThat(m.reported()).isNull());
        assertThat(detail.methods()).allSatisfy(m -> assertThat(m.difference()).isNull());
    }

    @Test
    @DisplayName("conciliación: el valor verificado se guarda por medio y la diferencia es verificado - ventas")
    void savesReportedAmountPerMethod() {
        when(sessions.sumElectronicPaymentsByMethod(1L)).thenReturn(List.<Object[]>of(
                new Object[] { "NEQUI", 28_000L }, new Object[] { "DAVIPLATA", 20_000L }));
        var nequi = new CashMethodReport(1L, "NEQUI", 30_000);
        when(methodReports.findByCashSessionId(1L)).thenReturn(List.of(nequi));

        CashService.Detail detail = service.saveCount(count(100_000, 1), null, reports("NEQUI", 30_000));

        ArgumentCaptor<CashMethodReport> saved = ArgumentCaptor.forClass(CashMethodReport.class);
        verify(methodReports, never()).save(saved.capture()); // NEQUI ya existía: se actualiza, no se duplica
        var byCode = detail.methods().stream().collect(java.util.stream.Collectors.toMap(CashService.MethodReconciliation::code, m -> m));
        assertThat(byCode.get("NEQUI").reported()).isEqualTo(30_000);
        assertThat(byCode.get("NEQUI").difference()).isEqualTo(2_000); // sobrante de 2.000 en Nequi
        assertThat(byCode.get("DAVIPLATA").reported()).isNull();       // sin verificar: no es 0
        assertThat(byCode.get("DAVIPLATA").difference()).isNull();
    }

    @Test
    @DisplayName("conciliación: un medio nuevo se inserta y el que ya no viene se borra; sin lista no se toca nada")
    void replacesTheSavedSetOfReports() {
        var nequi = new CashMethodReport(1L, "NEQUI", 30_000);
        when(methodReports.findByCashSessionId(1L)).thenReturn(List.of(nequi));

        service.saveCount(count(100_000, 1), null, reports("DAVIPLATA", 10_000));
        verify(methodReports).delete(nequi);
        ArgumentCaptor<CashMethodReport> saved = ArgumentCaptor.forClass(CashMethodReport.class);
        verify(methodReports).save(saved.capture());
        assertThat(saved.getValue().getMethodCode()).isEqualTo("DAVIPLATA");
        assertThat(saved.getValue().getReportedAmount()).isEqualTo(10_000);

        org.mockito.Mockito.clearInvocations(methodReports);
        service.saveCount(count(100_000, 1), null, null);
        verify(methodReports, never()).delete(any());
        verify(methodReports, never()).save(any());
    }

    @Test
    @DisplayName("conciliación: rechaza valor negativo o sobre el tope, efectivo, medio inactivo o desconocido y repetidos; no guarda nada")
    void rejectsInvalidReports() {
        assertRejected(() -> service.saveCount(count(1_000, 1), null, reports("NEQUI", -1)), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, 1), null, reports("NEQUI", CashService.MAX_AMOUNT + 1)), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, 1), null, reports("CASH", 5_000)), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, 1), null, reports("CARD", 5_000)), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, 1), null, reports("PAYPAL", 5_000)), HttpStatus.BAD_REQUEST, null);
        assertRejected(() -> service.saveCount(count(1_000, 1), null, reports("NEQUI", 1, "NEQUI", 2)), HttpStatus.BAD_REQUEST, null);
        verify(methodReports, never()).save(any());
        verify(methodReports, never()).delete(any());
        verify(counts, never()).saveAll(any());
    }

    @Test
    @DisplayName("conciliación: un medio que hoy está inactivo pero vendió en el turno sigue apareciendo")
    void inactiveMethodWithSalesStillAppears() {
        when(sessions.sumElectronicPaymentsByMethod(1L)).thenReturn(List.<Object[]>of(new Object[] { "CARD", 12_000L }));

        CashService.Detail detail = service.current().orElseThrow();

        assertThat(detail.methods()).extracting(CashService.MethodReconciliation::code).contains("CARD");
    }
}
