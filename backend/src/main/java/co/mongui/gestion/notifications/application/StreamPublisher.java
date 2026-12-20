package co.mongui.gestion.notifications.application;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import co.mongui.gestion.accounts.application.ItemAlerts;
import co.mongui.gestion.accounts.application.RealtimeEvents;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.options.application.ItemOptionReader;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.Role;

/** Eventos de cocina del catálogo de docs/06 §7.2, entregados al confirmarse la transacción que los originó. */
@Component
class StreamPublisher implements RealtimeEvents {

    private final StreamHub hub;
    private final DiningTableRepository tables;
    private final ItemOptionReader itemOptions;

    StreamPublisher(StreamHub hub, DiningTableRepository tables, ItemOptionReader itemOptions) {
        this.hub = hub;
        this.tables = tables;
        this.itemOptions = itemOptions;
    }

    @Override
    public void commandCreated(long commandId, int sequence, Instant sentAt, long tableId,
            List<CommandItem> kitchenItems) {
        if (kitchenItems.isEmpty()) {
            return;
        }
        int table = tables.findById(tableId).orElseThrow().getNumber();
        // Sin precios: cocina no los ve (CA-15); las opciones van sin recargo.
        var options = itemOptions.byItems(kitchenItems.stream().map(CommandItem::getId).toList());
        List<Map<String, Object>> items = kitchenItems.stream().map(i -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", i.getId());
            item.put("product", i.getProductName());
            item.put("quantity", i.getQuantity());
            item.put("note", i.getNote());
            item.put("options", options.getOrDefault(i.getId(), List.of()).stream()
                    .map(o -> Map.of("groupName", o.groupName(), "name", o.name())).toList());
            return item;
        }).toList();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("commandId", commandId);
        data.put("sequence", sequence);
        data.put("sentAt", sentAt);
        data.put("table", table);
        data.put("items", items);
        StreamHub.Event event = new StreamHub.Event(null, "kds.command.created", data);
        AfterCommit.run(() -> hub.toRoles(Set.of(Role.KITCHEN), event));
    }

    @Override
    public void itemCancelled(long itemId, long tableId, long waiterId) {
        int table = tables.findById(tableId).orElseThrow().getNumber();
        StreamHub.Event event = new StreamHub.Event(null, "kds.item.cancelled",
                Map.of("itemId", itemId, "table", table));
        AfterCommit.run(() -> {
            hub.toRoles(Set.of(Role.KITCHEN), event);
            hub.toUser(waiterId, event);
        });
    }

    @Override
    public void tableReleased(long tableId, int tableNumber, long accountId, long waiterId) {
        StreamHub.Event event = new StreamHub.Event(null, "table.released",
                Map.of("tableId", tableId, "table", tableNumber, "accountId", accountId, "waiterId", waiterId));
        AfterCommit.run(() -> hub.toRoles(Set.of(Role.ADMIN, Role.CASHIER, Role.WAITER), event));
    }

    @Override
    public void accountVoided(long accountId, long tableId) {
        StreamHub.Event event = new StreamHub.Event(null, "account.voided", Map.of("accountId", accountId, "tableId", tableId));
        AfterCommit.run(() -> hub.toRoles(Set.of(Role.ADMIN, Role.CASHIER, Role.WAITER), event));
    }

    @Override
    public void cashSessionVoided(long cashSessionId) {
        StreamHub.Event event = new StreamHub.Event(null, "cash.voided", Map.of("cashSessionId", cashSessionId));
        AfterCommit.run(() -> hub.toRoles(Set.of(Role.ADMIN, Role.CASHIER), event));
    }

    @Override
    public void dataReset() {
        StreamHub.Event event = new StreamHub.Event(null, "data.reset", Map.of());
        AfterCommit.run(() -> hub.toRoles(Set.of(Role.values()), event));
    }

    @Override
    public void itemUpdated(long itemId, ItemStatus status, ItemAlerts.AlertState alert) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("itemId", itemId);
        data.put("status", status.name());
        if (alert != null) {
            data.put("alert", Map.of("status", alert.status(), "recipient", alert.recipient()));
        }
        StreamHub.Event event = new StreamHub.Event(null, "kds.item.updated", data);
        AfterCommit.run(() -> hub.toRoles(Set.of(Role.KITCHEN, Role.ADMIN), event));
    }
}
