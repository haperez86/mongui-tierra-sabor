package co.mongui.gestion.cash.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static co.mongui.gestion.cash.application.CashHistoryService.StatusFilter.ALL;
import static co.mongui.gestion.cash.application.CashHistoryService.StatusFilter.CLOSED;
import static co.mongui.gestion.cash.application.CashHistoryService.StatusFilter.OPEN;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.cash.domain.CashMovement;
import co.mongui.gestion.cash.domain.CashMovementType;
import co.mongui.gestion.cash.domain.CashResult;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.domain.CashSessionStatus;
import co.mongui.gestion.cash.infrastructure.CashMovementRepository;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** Historial de caja del administrador (Fase 7C) sin base de datos. */
class CashHistoryServiceTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    // 2026-12-06 20:00 en Bogotá (UTC-5): ya es 7 en UTC
    private static final Instant NOW = Instant.parse("2026-12-07T01:00:00Z");

    private CashSessionRepository sessions;
    private CashMovementRepository movements;
    private AppUserRepository users;
    private CashHistoryService service;

    @BeforeEach
    void setUp() {
        sessions = mock(CashSessionRepository.class);
        movements = mock(CashMovementRepository.class);
        users = mock(AppUserRepository.class);
        service = new CashHistoryService(sessions, movements, users, Clock.fixed(NOW, ZoneId.of("UTC")), BOGOTA);
        AppUser admin = new AppUser("admin", "Administrador demo", "x", Role.ADMIN, NOW);
        ReflectionTestUtils.setField(admin, "id", 1L);
        AppUser other = new AppUser("otro", "Otra Admin", "x", Role.ADMIN, NOW);
        ReflectionTestUtils.setField(other, "id", 2L);
        when(users.findAllById(any())).thenReturn(List.of(admin, other));
    }

    /** Turno cerrado: base 100.000, esperado y contado guardados al cerrar. */
    private CashSession closed(long id, long expected, long counted, long openedBy, long closedBy) {
        CashSession s = CashSession.open(100_000, openedBy, NOW.minusSeconds(36_000));
        ReflectionTestUtils.setField(s, "id", id);
        s.recordCount("Todo cuadra", NOW.minusSeconds(900), expected);
        s.close(closedBy, NOW.minusSeconds(600), expected, counted);
        return s;
    }

    private void page(List<CashSession> content, long total) {
        Page<CashSession> p = new PageImpl<>(content, PageRequest.of(0, 20), total);
        when(sessions.findOpenedBetween(any(), any(), any(), any(Pageable.class))).thenReturn(p);
    }

    @Test
    @DisplayName("sin fechas: los últimos 30 días hasta hoy en hora de Bogotá, no en UTC")
    void defaultsToTheLast30BusinessDays() {
        page(List.of(), 0);

        service.search(CLOSED, null, null, 0, 20);

        var from = ArgumentCaptor.forClass(Instant.class);
        var to = ArgumentCaptor.forClass(Instant.class);
        verify(sessions).findOpenedBetween(any(), from.capture(), to.capture(), any(Pageable.class));
        // hoy es 6 de diciembre en Bogotá aunque en UTC ya sea 7: 7 nov .. 6 dic (30 días)
        assertThat(from.getValue()).isEqualTo(LocalDate.of(2026, 11, 7).atStartOfDay(BOGOTA).toInstant());
        assertThat(to.getValue()).isEqualTo(LocalDate.of(2026, 12, 7).atStartOfDay(BOGOTA).toInstant());
    }

    @Test
    @DisplayName("una página vacía no consulta pagos, movimientos ni usuarios")
    void emptyPageSkipsTheAggregates() {
        page(List.of(), 0);

        var result = service.search(CLOSED, null, null, 0, 20);

        assertThat(result.rows()).isEmpty();
        assertThat(result.totalElements()).isZero();
        verifyNoInteractions(movements, users);
    }

    @Test
    @DisplayName("cada turno lleva lo guardado al cerrar y las sumas reales de pagos y movimientos, con quién abrió y cerró")
    void rowsCarryStoredFiguresAndAggregates() {
        // 100.000 + 45.000 ventas + 20.000 ingresos − 5.000 egresos = 160.000; contado 155.000: faltante de 5.000
        page(List.of(closed(10, 160_000, 155_000, 1, 2), closed(11, 100_000, 100_000, 1, 1)), 2);
        when(sessions.sumCashPaymentsBySession(any())).thenReturn(List.<Object[]>of(new Object[] { 10L, 45_000L }));
        when(movements.sumBySessionsAndType(any())).thenReturn(List.of(
                new Object[] { 10L, CashMovementType.IN, 20_000L }, new Object[] { 10L, CashMovementType.OUT, 5_000L }));

        var result = service.search(CLOSED, null, null, 0, 20);

        assertThat(result.rows()).hasSize(2);
        var a = result.rows().get(0);
        assertThat(a.cashSales()).isEqualTo(45_000);
        assertThat(a.cashIn()).isEqualTo(20_000);
        assertThat(a.cashOut()).isEqualTo(5_000);
        assertThat(a.session().getExpectedCash()).isEqualTo(160_000);
        assertThat(a.session().getCountedCash()).isEqualTo(155_000);
        assertThat(a.session().getDifference()).isEqualTo(-5_000);
        assertThat(a.result()).isEqualTo(CashResult.SHORTAGE);
        assertThat(a.openedBy()).isEqualTo("Administrador demo");
        assertThat(a.closedBy()).isEqualTo("Otra Admin");
        // un turno sin ventas ni movimientos suma 0, no inventa datos
        var b = result.rows().get(1);
        assertThat(b.cashSales()).isZero();
        assertThat(b.cashIn()).isZero();
        assertThat(b.cashOut()).isZero();
        assertThat(b.result()).isEqualTo(CashResult.EXACT);
    }

    @Test
    @DisplayName("sin N+1: un solo lote de ventas y uno de movimientos para toda la página")
    void aggregatesInBatches() {
        page(List.of(closed(10, 100_000, 100_000, 1, 1), closed(11, 100_000, 100_000, 1, 1), closed(12, 100_000, 100_000, 1, 1)), 3);
        when(sessions.sumCashPaymentsBySession(any())).thenReturn(List.of());
        when(movements.sumBySessionsAndType(any())).thenReturn(List.of());

        service.search(CLOSED, null, null, 0, 20);

        verify(sessions, times(1)).sumCashPaymentsBySession(List.of(10L, 11L, 12L));
        verify(movements, times(1)).sumBySessionsAndType(List.of(10L, 11L, 12L));
        verify(users, times(1)).findAllById(any());
    }

    @Test
    @DisplayName("un sobrante se informa como SURPLUS")
    void surplusResult() {
        page(List.of(closed(10, 100_000, 103_000, 1, 1)), 1);
        when(sessions.sumCashPaymentsBySession(any())).thenReturn(List.of());
        when(movements.sumBySessionsAndType(any())).thenReturn(List.of());

        assertThat(service.search(CLOSED, null, null, 0, 20).rows().get(0).result()).isEqualTo(CashResult.SURPLUS);
    }

    @Test
    @DisplayName("rango invertido, de más de 366 días, página negativa y tamaño fuera de 1..50: 400 sin consultar")
    void rejectsInvalidParameters() {
        LocalDate d = LocalDate.of(2026, 12, 1);
        for (Runnable call : List.<Runnable>of(
                () -> service.search(CLOSED, d.plusDays(5), d, 0, 20),
                () -> service.search(CLOSED, d.minusDays(366), d, 0, 20),
                () -> service.search(CLOSED, null, null, -1, 20),
                () -> service.search(CLOSED, null, null, 0, 0),
                () -> service.search(CLOSED, null, null, 0, 51))) {
            assertThatThrownBy(call::run).isInstanceOfSatisfying(BusinessException.class,
                    e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        }
        verifyNoInteractions(sessions, movements, users);
    }

    @Test
    @DisplayName("el rango admite exactamente 366 días y el tamaño 50")
    void acceptsTheLimits() {
        page(List.of(), 0);
        LocalDate d = LocalDate.of(2026, 12, 1);

        service.search(CLOSED, d.minusDays(365), d, 0, 50);

        verify(sessions).findOpenedBetween(any(), any(), any(), any(Pageable.class));
    }

    @Test
    @DisplayName("el filtro de estado pide solo esos turnos y nunca los anulados")
    void statusFilterNeverAsksForVoidedSessions() {
        page(List.of(), 0);

        service.search(CLOSED, null, null, 0, 20);
        service.search(OPEN, null, null, 0, 20);
        service.search(ALL, null, null, 0, 20);

        verify(sessions).findOpenedBetween(eq(List.of(CashSessionStatus.CLOSED)), any(), any(), any(Pageable.class));
        verify(sessions).findOpenedBetween(eq(List.of(CashSessionStatus.OPEN)), any(), any(), any(Pageable.class));
        verify(sessions).findOpenedBetween(eq(List.of(CashSessionStatus.OPEN, CashSessionStatus.CLOSED)), any(), any(),
                any(Pageable.class));
    }

    @Test
    @DisplayName("el turno abierto trae el esperado al momento y sin contado, diferencia, resultado ni cierre")
    void openShiftHasLiveExpectedCashAndNoClosingFigures() {
        CashSession open = CashSession.open(100_000, 1L, NOW.minusSeconds(3_600));
        ReflectionTestUtils.setField(open, "id", 20L);
        page(List.of(open), 1);
        when(sessions.sumCashPaymentsBySession(any())).thenReturn(List.<Object[]>of(new Object[] { 20L, 45_000L }));
        when(movements.sumBySessionsAndType(any())).thenReturn(List.of(
                new Object[] { 20L, CashMovementType.IN, 20_000L }, new Object[] { 20L, CashMovementType.OUT, 5_000L }));

        var row = service.search(OPEN, null, null, 0, 20).rows().get(0);

        assertThat(row.expectedCash()).isEqualTo(160_000);
        assertThat(row.result()).isNull();
        assertThat(row.closedBy()).isNull();
        assertThat(row.session().getCountedCash()).isNull();
    }

    @Test
    @DisplayName("los movimientos llevan turno, concepto y quién los registró")
    void movementsCarryTheUserName() {
        CashMovement move = new CashMovement(10L, CashMovementType.OUT, 5_000, "Hielo", 2L, NOW);
        when(movements.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(move), PageRequest.of(0, 20), 1));

        var result = service.movements(null, null, null, null, 0, 20);

        assertThat(result.rows()).hasSize(1);
        assertThat(result.rows().get(0).movement().getReason()).isEqualTo("Hielo");
        assertThat(result.rows().get(0).userName()).isEqualTo("Otra Admin");
        assertThat(result.totalElements()).isEqualTo(1);
    }

    @Test
    @DisplayName("los movimientos validan rango y página igual que los turnos")
    void movementsRejectInvalidParameters() {
        LocalDate d = LocalDate.of(2026, 12, 1);
        for (Runnable call : List.<Runnable>of(
                () -> service.movements(d.plusDays(5), d, null, null, 0, 20),
                () -> service.movements(d.minusDays(366), d, null, null, 0, 20),
                () -> service.movements(null, null, null, null, -1, 20),
                () -> service.movements(null, null, null, null, 0, 51))) {
            assertThatThrownBy(call::run).isInstanceOfSatisfying(BusinessException.class,
                    e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        }
        verifyNoInteractions(sessions, movements, users);
    }
}
