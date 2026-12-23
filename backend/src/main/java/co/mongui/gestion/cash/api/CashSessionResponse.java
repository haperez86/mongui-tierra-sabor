package co.mongui.gestion.cash.api;

import java.time.Instant;
import java.util.List;

import co.mongui.gestion.cash.application.CashService;
import co.mongui.gestion.cash.domain.CashMovement;

/**
 * Turno de caja con su resumen. {@code countedCash}, {@code difference} y {@code result} son nulos mientras no haya un
 * arqueo guardado. {@code countStale}: el efectivo esperado cambió después del conteo, hay que guardarlo de nuevo.
 * {@code closeRequired}: el turno está abierto y es de una jornada anterior; no se cobra hasta cerrarlo y abrir otro.
 */
public record CashSessionResponse(Long id, String status, long openingAmount, Instant openedAt, String openedBy,
        Instant closedAt, String closedBy, long cashSales, long cashIn, long cashOut, long expectedCash,
        Long countedCash, Long difference, String result, List<CountRef> counts, List<MovementResponse> movements,
        String observations, Instant countSavedAt, boolean countStale, List<MethodResponse> electronic,
        boolean closeRequired) {

    public record CountRef(int denomination, int quantity) {
    }

    /**
     * Conciliación de un medio electrónico: ventas registradas, valor verificado y diferencia (verificado - ventas).
     * {@code reported} y {@code difference} son nulos si el medio no se verificó. No son efectivo del cajón.
     */
    public record MethodResponse(String code, String name, long sales, Long reported, Long difference) {
    }

    public record MovementResponse(Long id, String type, long amount, String reason, String userName,
            Instant createdAt) {

        static MovementResponse from(CashMovement m, String userName) {
            return new MovementResponse(m.getId(), m.getType().name(), m.getAmount(), m.getReason(), userName,
                    m.getCreatedAt());
        }
    }

    static CashSessionResponse from(CashService.Detail d) {
        var s = d.session();
        return new CashSessionResponse(s.getId(), s.getStatus().name(), s.getOpeningAmount(), s.getOpenedAt(),
                d.names().getOrDefault(s.getOpenedBy(), ""), s.getClosedAt(),
                s.getClosedBy() == null ? null : d.names().getOrDefault(s.getClosedBy(), ""), d.cashSales(),
                d.cashIn(), d.cashOut(), d.expectedCash(), d.countedCash(), d.difference(),
                d.result() == null ? null : d.result().name(),
                d.counts().stream().map(c -> new CountRef(c.getDenomination(), c.getQuantity())).toList(),
                d.movements().stream().map(m -> MovementResponse.from(m, d.names().getOrDefault(m.getUserId(), ""))).toList(),
                s.getObservations(), s.getCountSavedAt(), d.countStale(),
                d.methods().stream().map(m -> new MethodResponse(m.code(), m.name(), m.sales(), m.reported(), m.difference())).toList(),
                d.closeRequired());
    }
}
