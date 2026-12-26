package co.mongui.gestion.cash.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.cash.application.CashHistoryService;

/** Una página de movimientos de efectivo de todos los turnos. */
public record CashMovementHistoryResponse(List<Row> movements, int page, int size, long totalElements, int totalPages) {

    public record Row(Long id, Long sessionId, String type, long amount, String reason, String userName,
            Instant createdAt) {

        static Row from(CashHistoryService.MovementRow r) {
            var m = r.movement();
            return new Row(m.getId(), m.getCashSessionId(), m.getType().name(), m.getAmount(), m.getReason(),
                    r.userName(), m.getCreatedAt());
        }
    }

    static CashMovementHistoryResponse from(CashHistoryService.Movements r) {
        return new CashMovementHistoryResponse(r.rows().stream().map(Row::from).toList(), r.page(), r.size(),
                r.totalElements(), r.totalPages());
    }
}
