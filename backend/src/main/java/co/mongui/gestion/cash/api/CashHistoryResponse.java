package co.mongui.gestion.cash.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.cash.application.CashHistoryService;

/** Una página del historial de caja: turnos cerrados con sus cifras guardadas. */
public record CashHistoryResponse(List<Row> sessions, int page, int size, long totalElements, int totalPages) {

    public record Row(Long id, Instant openedAt, String openedBy, Instant closedAt, String closedBy, long openingAmount,
            long cashSales, long cashIn, long cashOut, long expectedCash, long countedCash, long difference, String result,
            String observations) {

        static Row from(CashHistoryService.Row r) {
            var s = r.session();
            return new Row(s.getId(), s.getOpenedAt(), r.openedBy(), s.getClosedAt(), r.closedBy(), s.getOpeningAmount(),
                    r.cashSales(), r.cashIn(), r.cashOut(), s.getExpectedCash(), s.getCountedCash(), s.getDifference(),
                    r.result() == null ? null : r.result().name(), s.getObservations());
        }
    }

    static CashHistoryResponse from(CashHistoryService.Result r) {
        return new CashHistoryResponse(r.rows().stream().map(Row::from).toList(), r.page(), r.size(),
                r.totalElements(), r.totalPages());
    }
}
