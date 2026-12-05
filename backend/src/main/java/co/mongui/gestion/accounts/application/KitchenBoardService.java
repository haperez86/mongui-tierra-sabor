package co.mongui.gestion.accounts.application;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.KitchenRow;

/** Tablero de cocina: los platos vivos de cocina agrupados por comanda, del ticket más antiguo al más nuevo. */
@Service
public class KitchenBoardService {

    /** Ticket de cocina: una comanda con sus platos de cocina vivos. */
    public record Ticket(long commandId, int sequence, int table, Instant sentAt, List<Row> items) {
    }

    public record Row(KitchenRow row) {
    }

    /** Tablero con la hora del servidor, para que el cronómetro de los tickets no dependa del reloj del cliente. */
    public record Board(Instant serverTime, List<Ticket> tickets) {
    }

    private final CommandItemRepository items;
    private final Clock clock;

    public KitchenBoardService(CommandItemRepository items, Clock clock) {
        this.items = items;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Board board() {
        Map<Long, List<KitchenRow>> byCommand = new LinkedHashMap<>();
        for (KitchenRow row : items.findKitchenBoard()) {
            byCommand.computeIfAbsent(row.commandId(), k -> new ArrayList<>()).add(row);
        }
        List<Ticket> tickets = byCommand.values().stream()
                .map(rows -> new Ticket(rows.getFirst().commandId(), rows.getFirst().sequence(),
                        rows.getFirst().tableNumber(), rows.getFirst().sentAt(), rows.stream().map(Row::new).toList()))
                .toList();
        return new Board(clock.instant(), tickets);
    }
}
