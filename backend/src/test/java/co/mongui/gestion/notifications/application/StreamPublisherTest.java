package co.mongui.gestion.notifications.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.application.ItemAlerts;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.Role;
import tools.jackson.databind.json.JsonMapper;

/**
 * Qué se publica por SSE y a quién (P3). Se comprueba lo que realmente se transmite: el destinatario de cada evento y
 * cada campo de su carga, serializada como la envía el canal. Sin base de datos: el hub es un doble.
 */
class StreamPublisherTest {

    private static final Instant NOW = Instant.parse("2026-12-06T15:00:00Z");
    /** Valores distintivos: si alguno aparece en una carga, se filtró un dato financiero. */
    private static final long UNIT_PRICE = 987_654;

    private StreamHub hub;
    private StreamPublisher publisher;
    private co.mongui.gestion.options.application.ItemOptionReader itemOptions;

    @BeforeEach
    void setUp() {
        hub = mock(StreamHub.class);
        DiningTableRepository tables = mock(DiningTableRepository.class);
        DiningTable table = mock(DiningTable.class);
        when(table.getNumber()).thenReturn(4);
        when(tables.findById(anyLong())).thenReturn(Optional.of(table));
        itemOptions = mock(co.mongui.gestion.options.application.ItemOptionReader.class);
        publisher = new StreamPublisher(hub, tables, itemOptions);
    }

    private static CommandItem item(long id, String product, int quantity, String note) {
        CommandItem item = new CommandItem(9L, 5L, 3L, product, UNIT_PRICE, quantity, note, true, NOW);
        ReflectionTestUtils.setField(item, "id", id);
        return item;
    }

    private static String wire(StreamHub.Event event) {
        return JsonMapper.builder().build().writeValueAsString(event.data());
    }

    private static void assertNoFinancialData(String wire) {
        assertThat(wire).doesNotContain(String.valueOf(UNIT_PRICE)).doesNotContainIgnoringCase("price")
                .doesNotContainIgnoringCase("precio").doesNotContainIgnoringCase("total")
                .doesNotContainIgnoringCase("subtotal").doesNotContainIgnoringCase("amount")
                .doesNotContainIgnoringCase("payment").doesNotContainIgnoringCase("pago")
                .doesNotContainIgnoringCase("reference");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> data(StreamHub.Event event) {
        return (Map<String, Object>) event.data();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> alert(StreamHub.Event event) {
        return (Map<String, Object>) data(event).get("alert");
    }

    @Test
    @DisplayName("kds.command.created: solo KITCHEN; lleva los datos para preparar y ni un precio ni un importe")
    void commandCreatedGoesToKitchenWithoutPrices() {
        publisher.commandCreated(9, 2, NOW, 3, List.of(item(21, "Trucha", 2, "sin sal"), item(22, "Sopa", 1, null)));

        var event = ArgumentCaptor.forClass(StreamHub.Event.class);
        verify(hub).toRoles(eq(Set.of(Role.KITCHEN)), event.capture());
        verifyNoMoreInteractions(hub);
        assertThat(event.getValue().name()).isEqualTo("kds.command.created");
        assertThat(event.getValue().id()).isNull();
        assertThat(data(event.getValue()).keySet()).containsExactly("commandId", "sequence", "sentAt", "table", "items");
        assertThat(data(event.getValue())).containsEntry("table", 4).containsEntry("commandId", 9L);
        @SuppressWarnings("unchecked")
        var items = (List<Map<String, Object>>) data(event.getValue()).get("items");
        assertThat(items).hasSize(2);
        assertThat(items.get(0)).containsExactly(Map.entry("id", 21L), Map.entry("product", "Trucha"),
                Map.entry("quantity", 2), Map.entry("note", "sin sal"), Map.entry("options", List.of()));
        assertThat(items.get(1).keySet()).containsExactly("id", "product", "quantity", "note", "options");
        assertNoFinancialData(wire(event.getValue()));
    }

    @Test
    @DisplayName("kds.command.created: la opción elegida viaja con grupo y nombre, sin recargo")
    void commandCreatedCarriesTheChosenOptionWithoutItsSurcharge() {
        when(itemOptions.byItems(any())).thenReturn(Map.of(21L, List.of(
                new co.mongui.gestion.options.application.OptionViews.ItemOptionView("Tipo", "Ranchera", 1500))));

        publisher.commandCreated(9, 2, NOW, 3, List.of(item(21, "Arepa rellena", 1, null)));

        var event = ArgumentCaptor.forClass(StreamHub.Event.class);
        verify(hub).toRoles(eq(Set.of(Role.KITCHEN)), event.capture());
        @SuppressWarnings("unchecked")
        var items = (List<Map<String, Object>>) data(event.getValue()).get("items");
        assertThat(items.get(0)).containsEntry("options", List.of(Map.of("groupName", "Tipo", "name", "Ranchera")));
        assertNoFinancialData(wire(event.getValue()));
    }

    @Test
    @DisplayName("kds.command.created: una comanda sin platos de cocina no publica nada")
    void commandWithoutKitchenItemsPublishesNothing() {
        publisher.commandCreated(9, 2, NOW, 3, List.of());

        verifyNoInteractions(hub);
    }

    @Test
    @DisplayName("kds.item.cancelled: KITCHEN y solo el mesero responsable; ni ADMIN, ni cajero ni otro mesero; carga mínima")
    void itemCancelledGoesToKitchenAndTheResponsibleWaiterOnly() {
        publisher.itemCancelled(21, 3, 77);

        var event = ArgumentCaptor.forClass(StreamHub.Event.class);
        verify(hub).toRoles(eq(Set.of(Role.KITCHEN)), event.capture());
        verify(hub).toUser(eq(77L), any(StreamHub.Event.class));
        verifyNoMoreInteractions(hub);
        assertThat(event.getValue().name()).isEqualTo("kds.item.cancelled");
        assertThat(data(event.getValue())).containsOnlyKeys("itemId", "table").containsEntry("table", 4);
        assertNoFinancialData(wire(event.getValue()));
    }

    @Test
    @DisplayName("kds.item.updated: KITCHEN y ADMIN, nadie más; sin alerta lleva solo el id y el estado")
    void itemUpdatedGoesToKitchenAndAdmin() {
        publisher.itemUpdated(21, ItemStatus.READY, null);

        var event = ArgumentCaptor.forClass(StreamHub.Event.class);
        verify(hub).toRoles(eq(Set.of(Role.KITCHEN, Role.ADMIN)), event.capture());
        verify(hub, never()).toUser(anyLong(), any());
        verifyNoMoreInteractions(hub);
        assertThat(event.getValue().name()).isEqualTo("kds.item.updated");
        assertThat(data(event.getValue())).containsOnlyKeys("itemId", "status").containsEntry("status", "READY");
        assertNoFinancialData(wire(event.getValue()));
    }

    @Test
    @DisplayName("kds.item.updated con alerta: añade solo el estado de la alerta y el nombre del mesero destinatario")
    void itemUpdatedWithAlertCarriesOnlyTheAlertState() {
        publisher.itemUpdated(21, ItemStatus.READY, new ItemAlerts.AlertState("RECEIVED", "Laura Gómez"));

        var event = ArgumentCaptor.forClass(StreamHub.Event.class);
        verify(hub).toRoles(eq(Set.of(Role.KITCHEN, Role.ADMIN)), event.capture());
        assertThat(data(event.getValue())).containsOnlyKeys("itemId", "status", "alert");
        assertThat(alert(event.getValue())).containsOnlyKeys("status", "recipient")
                .containsEntry("status", "RECEIVED").containsEntry("recipient", "Laura Gómez");
        assertNoFinancialData(wire(event.getValue()));
    }
}
