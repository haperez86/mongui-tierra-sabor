package co.mongui.gestion.cashier.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;

import co.mongui.gestion.cashier.application.CashierActivityQueries.LineRow;
import co.mongui.gestion.cashier.application.CashierActivityQueries.MethodTotal;
import co.mongui.gestion.cashier.application.CashierActivityQueries.PaymentRow;
import co.mongui.gestion.cashier.application.CashierActivityQueries.Totals;
import co.mongui.gestion.shared.error.BusinessException;

class CashierActivityServiceTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    private static final long ME = 7L;

    private final CashierActivityQueries queries = mock(CashierActivityQueries.class);
    // 2026-12-07 02:00 UTC is still 06/12 in Bogotá (UTC-5): "today" must follow the business zone.
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-07T02:00:00Z"), ZoneOffset.UTC);
    private final CashierActivityService service = new CashierActivityService(queries, clock, BOGOTA);

    @Test
    void everyQueryIsScopedToTheGivenCashierAndNoOtherId() {
        when(queries.totals(anyLong(), any(), any())).thenReturn(new Totals(0, 0));
        service.summary(ME, null, null);
        verify(queries).totals(org.mockito.ArgumentMatchers.eq(ME), any(), any());
        verify(queries).methodTotals(org.mockito.ArgumentMatchers.eq(ME), any(), any());
    }

    @Test
    void withoutDatesThePeriodIsTodayInBogotaNotInUtc() {
        when(queries.totals(anyLong(), any(), any())).thenReturn(new Totals(0, 0));
        var view = service.summary(ME, null, null);
        assertThat(view.from()).isEqualTo(LocalDate.of(2026, 12, 6));
        assertThat(view.to()).isEqualTo(LocalDate.of(2026, 12, 6));
        verify(queries).totals(ME, LocalDate.of(2026, 12, 6).atStartOfDay(BOGOTA).toInstant(),
                LocalDate.of(2026, 12, 7).atStartOfDay(BOGOTA).toInstant());
    }

    @Test
    void aRangeIsInclusiveInBusinessDays() {
        when(queries.totals(anyLong(), any(), any())).thenReturn(new Totals(0, 0));
        service.summary(ME, LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 15));
        verify(queries).totals(ME, LocalDate.of(2026, 11, 1).atStartOfDay(BOGOTA).toInstant(),
                LocalDate.of(2026, 11, 16).atStartOfDay(BOGOTA).toInstant());
    }

    @Test
    void invalidRangesAreRejected() {
        assertThatThrownBy(() -> service.summary(ME, LocalDate.of(2026, 11, 1), null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.summary(ME, LocalDate.of(2026, 11, 5), LocalDate.of(2026, 11, 1)))
                .isInstanceOf(BusinessException.class);
        verify(queries, never()).totals(anyLong(), any(), any());
    }

    @Test
    void summaryCountsPaymentsNotLinesAndAveragesTheAppliedTotal() {
        // 3 payments, one of them combined (Nequi + cash): 100.000 applied overall.
        when(queries.totals(anyLong(), any(), any())).thenReturn(new Totals(3, 100_000));
        when(queries.methodTotals(anyLong(), any(), any())).thenReturn(List.of(
                new MethodTotal("CASH", "Efectivo", 2, 60_000), new MethodTotal("NEQUI", "Nequi", 2, 40_000)));
        var view = service.summary(ME, null, null);
        assertThat(view.payments()).isEqualTo(3);
        assertThat(view.total()).isEqualTo(100_000);
        assertThat(view.average()).isEqualTo(33_333);
        assertThat(view.methods()).extracting("amount").containsExactly(60_000L, 40_000L);
        assertThat(view.methods().stream().mapToLong(m -> m.amount()).sum()).isEqualTo(view.total());
    }

    @Test
    void averageIsZeroWithoutPayments() {
        when(queries.totals(anyLong(), any(), any())).thenReturn(new Totals(0, 0));
        assertThat(service.summary(ME, null, null).average()).isZero();
    }

    @Test
    void historyShowsAppliedAmountCashReceivedAndChangeButNeverInventsThem() {
        var at = Instant.parse("2026-12-06T20:00:00Z");
        when(queries.countPayments(anyLong(), any(), any())).thenReturn(2L);
        when(queries.page(anyLong(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), anyLong())).thenReturn(List.of(
                new PaymentRow(11, at, 39_500, 5, 105, 4), new PaymentRow(10, at.minusSeconds(60), 20_000, 4, 104, 2)));
        when(queries.lines(List.of(11L, 10L))).thenReturn(List.of(
                new LineRow(11, "CASH", "Efectivo", 39_500, null, 100_000L),
                new LineRow(10, "NEQUI", "Nequi", 20_000, "NQ1", null),
                new LineRow(10, "CARD", "Tarjeta", 1_000, null, null)));
        var page = service.payments(ME, null, null, 0, 20);
        var first = page.content().get(0);
        assertThat(first.lines()).hasSize(1);
        assertThat(first.lines().get(0).cashReceivedAmount()).isEqualTo(100_000);
        assertThat(first.lines().get(0).cashChange()).isEqualTo(60_500); // 100.000 received - 39.500 applied
        assertThat(first.total()).isEqualTo(39_500);
        var second = page.content().get(1);
        assertThat(second.lines().get(0).reference()).isEqualTo("NQ1");
        assertThat(second.lines()).allSatisfy(l -> {
            assertThat(l.cashReceivedAmount()).isNull(); // historical / digital: no invented data
            assertThat(l.cashChange()).isNull();
        });
    }

    @Test
    void historyPagesWithServerOffsetAndReportsTotals() {
        when(queries.countPayments(anyLong(), any(), any())).thenReturn(45L);
        when(queries.page(anyLong(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), anyLong())).thenReturn(List.of());
        var page = service.payments(ME, null, null, 2, 20);
        assertThat(page.totalElements()).isEqualTo(45);
        assertThat(page.totalPages()).isEqualTo(3);
        assertThat(page.page()).isEqualTo(2);
        assertThat(page.size()).isEqualTo(20);
        verify(queries).page(org.mockito.ArgumentMatchers.eq(ME), any(), any(), org.mockito.ArgumentMatchers.eq(20),
                org.mockito.ArgumentMatchers.eq(40L));
    }

    @Test
    void emptyHistorySkipsThePageAndLineQueries() {
        when(queries.countPayments(anyLong(), any(), any())).thenReturn(0L);
        var page = service.payments(ME, null, null, 0, 10);
        assertThat(page.content()).isEmpty();
        assertThat(page.totalPages()).isZero();
        verify(queries, never()).page(anyLong(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), anyLong());
        verify(queries, never()).lines(any());
    }

    @Test
    void onlyPageSizes10_20_50AreAcceptedAndPagesCannotBeNegative() {
        for (int size : new int[] { 0, 5, 15, 100 }) {
            assertThatThrownBy(() -> service.payments(ME, null, null, 0, size)).isInstanceOf(BusinessException.class);
        }
        assertThatThrownBy(() -> service.payments(ME, null, null, -1, 10)).isInstanceOf(BusinessException.class);
        verify(queries, never()).countPayments(anyLong(), any(), any());
    }
}
