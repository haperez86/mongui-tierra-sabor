package co.mongui.gestion.reports.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;

import co.mongui.gestion.reports.application.ReportQueries.KitchenTimes;
import co.mongui.gestion.reports.application.ReportQueries.MethodTotal;
import co.mongui.gestion.reports.application.ReportQueries.ProductTotal;
import co.mongui.gestion.reports.application.ReportQueries.Totals;
import co.mongui.gestion.shared.error.BusinessException;

class SalesReportServiceTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");

    private final ReportQueries queries = mock(ReportQueries.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-03-15T15:00:00Z"), ZoneOffset.UTC);
    private final SalesReportService service = new SalesReportService(queries, clock, BOGOTA);

    @Test
    void defaultsToTheCurrentMonthInTheBusinessZone() {
        when(queries.closedAccounts(any(), any())).thenReturn(new Totals(0, 0));
        when(queries.writtenOff(any(), any())).thenReturn(new Totals(0, 0));
        when(queries.kitchenTimes(any(), any())).thenReturn(new KitchenTimes(0, 0, 0));

        SalesReportView view = service.report(null, null, null);

        assertThat(view.period().month()).isEqualTo("2026-03");
        assertThat(view.period().from()).isEqualTo(LocalDate.of(2026, 3, 1));
        assertThat(view.period().to()).isEqualTo(LocalDate.of(2026, 3, 31));
        verify(queries).closedAccounts(LocalDate.of(2026, 3, 1).atStartOfDay(BOGOTA).toInstant(),
                LocalDate.of(2026, 4, 1).atStartOfDay(BOGOTA).toInstant());
    }

    @Test
    void buildsTotalsAverageMethodsProductsAndKitchen() {
        when(queries.closedAccounts(any(), any())).thenReturn(new Totals(3, 100_000));
        when(queries.writtenOff(any(), any())).thenReturn(new Totals(0, 0));
        when(queries.collected(any(), any())).thenReturn(100_000L);
        when(queries.methodTotals(any(), any())).thenReturn(List.of(new MethodTotal("CASH", "Efectivo", 2, 60_000),
                new MethodTotal("NEQUI", "Nequi", 1, 40_000)));
        when(queries.topProducts(any(), any(), eq(SalesReportService.TOP_LIMIT)))
                .thenReturn(List.of(new ProductTotal(9, "Bandeja", 5, 75_000)));
        when(queries.kitchenTimes(any(), any())).thenReturn(new KitchenTimes(4, 12.345, 30.04));

        SalesReportView view = service.report("2026-02", null, null);

        assertThat(view.accounts()).isEqualTo(3);
        assertThat(view.collected()).isEqualTo(100_000);
        assertThat(view.averageTicket()).isEqualTo(33_333);
        assertThat(view.paymentMethods()).hasSize(2);
        assertThat(view.paymentMethods().get(0).code()).isEqualTo("CASH");
        assertThat(view.paymentMethods().get(0).total()).isEqualTo(60_000);
        assertThat(view.topProducts().get(0).name()).isEqualTo("Bandeja");
        assertThat(view.kitchen().dishes()).isEqualTo(4);
        assertThat(view.kitchen().averageMinutes()).isEqualTo(12.3);
        assertThat(view.kitchen().maxMinutes()).isEqualTo(30.0);
    }

    @Test
    void emptyPeriodHasZeroAverage() {
        when(queries.closedAccounts(any(), any())).thenReturn(new Totals(0, 0));
        when(queries.writtenOff(any(), any())).thenReturn(new Totals(0, 0));
        when(queries.kitchenTimes(any(), any())).thenReturn(new KitchenTimes(0, 0, 0));

        assertThat(service.report(null, null, null).averageTicket()).isZero();
    }

    @Test
    void rangeOverTheLimitIsRejected() {
        assertThatThrownBy(() -> service.report(null, LocalDate.of(2025, 1, 1), LocalDate.of(2026, 1, 2)))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void rangeNeedsBothDatesAndOrder() {
        assertThatThrownBy(() -> service.report(null, LocalDate.of(2026, 1, 1), null))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.report(null, LocalDate.of(2026, 2, 1), LocalDate.of(2026, 1, 1)))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void wrongMonthFormatIsRejected() {
        assertThatThrownBy(() -> service.report("marzo", null, null)).isInstanceOf(BusinessException.class);
    }

    @Test
    void aRangeOfExactly366DaysIsAccepted() {
        when(queries.closedAccounts(any(), any())).thenReturn(new Totals(0, 0));
        when(queries.writtenOff(any(), any())).thenReturn(new Totals(0, 0));
        when(queries.kitchenTimes(any(), any())).thenReturn(new KitchenTimes(0, 0, 0));

        SalesReportView view = service.report(null, LocalDate.of(2024, 1, 1), LocalDate.of(2024, 12, 31));

        assertThat(view.period().month()).isNull();
        verify(queries).topProducts(any(), any(), anyInt());
    }
}
