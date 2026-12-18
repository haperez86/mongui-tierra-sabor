package co.mongui.gestion.accounts.application;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.KitchenRow;
import co.mongui.gestion.options.application.ItemOptionReader;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;

/** Tablero de cocina: los platos vivos de cocina agrupados por comanda, del ticket más antiguo al más nuevo. */
@Service
public class KitchenBoardService {

    /** Ticket de cocina: una comanda con sus platos de cocina vivos. */
    public record Ticket(long commandId, int sequence, int table, Instant sentAt, List<Row> items) {
    }

    /** Plato del tablero con su alerta vigente ({@code null} si no está {@code READY} o no tiene notificación). */
    public record Row(KitchenRow row, ItemAlerts.AlertState alert, List<ItemOptionView> options) {

        public Row(KitchenRow row, ItemAlerts.AlertState alert) {
            this(row, alert, List.of());
        }
    }

    /** Tablero con la hora del servidor, para que el cronómetro de los tickets no dependa del reloj del cliente. */
    public record Board(Instant serverTime, List<Ticket> tickets) {
    }

    private final CommandItemRepository items;
    private final ItemAlerts alerts;
    private final ItemOptionReader itemOptions;
    private final Clock clock;

    public KitchenBoardService(CommandItemRepository items, ItemAlerts alerts, ItemOptionReader itemOptions, Clock clock) {
        this.items = items;
        this.alerts = alerts;
        this.itemOptions = itemOptions;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Board board() {
        List<KitchenRow> rows = items.findKitchenBoard();
        // La alerta se lee de la base de datos: el tablero se recupera aunque se haya perdido un evento SSE.
        Map<Long, ItemAlerts.AlertState> states = alerts.alertStates(rows.stream()
                .filter(r -> r.status() == ItemStatus.READY).map(KitchenRow::itemId).toList());
        Map<Long, List<ItemOptionView>> options = itemOptions.byItems(rows.stream().map(KitchenRow::itemId).toList());
        Map<Long, List<KitchenRow>> byCommand = new LinkedHashMap<>();
        for (KitchenRow row : rows) {
            byCommand.computeIfAbsent(row.commandId(), k -> new ArrayList<>()).add(row);
        }
        List<Ticket> tickets = byCommand.values().stream()
                .map(list -> new Ticket(list.getFirst().commandId(), list.getFirst().sequence(),
                        list.getFirst().tableNumber(), list.getFirst().sentAt(), list.stream().map(r -> new Row(r, states.get(r.itemId()), options.getOrDefault(r.itemId(), List.of()))).toList()))
                .toList();
        return new Board(clock.instant(), tickets);
    }
}
