package co.mongui.gestion.notifications.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.Command;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.CommandRepository;
import co.mongui.gestion.notifications.domain.Notification;
import co.mongui.gestion.notifications.infrastructure.NotificationRepository;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;
import tools.jackson.databind.json.JsonMapper;

/**
 * Eventos del mesero (P3): {@code item.ready} y {@code command.complete} llegan solo al mesero responsable de la cuenta,
 * con los datos para atender la mesa y sin ningún importe. Sin base de datos: repositorios y hub son dobles.
 */
class NotificationServiceStreamTest {

    private static final Instant NOW = Instant.parse("2026-12-06T15:00:00Z");
    private static final long WAITER = 77;
    private static final long UNIT_PRICE = 987_654;

    private StreamHub hub;
    private NotificationRepository notifications;
    private CommandRepository commands;
    private CommandItemRepository items;
    private NotificationService service;

    @BeforeEach
    void setUp() {
        hub = mock(StreamHub.class);
        notifications = mock(NotificationRepository.class);
        commands = mock(CommandRepository.class);
        items = mock(CommandItemRepository.class);
        AccountRepository accounts = mock(AccountRepository.class);
        DiningTableRepository tables = mock(DiningTableRepository.class);
        AppUserRepository users = mock(AppUserRepository.class);

        Account account = mock(Account.class);
        when(account.getTableId()).thenReturn(3L);
        when(account.getWaiterId()).thenReturn(WAITER);
        when(accounts.findById(5L)).thenReturn(Optional.of(account));
        DiningTable table = mock(DiningTable.class);
        when(table.getNumber()).thenReturn(4);
        when(tables.findById(3L)).thenReturn(Optional.of(table));
        AppUser waiter = new AppUser("laura", "Laura Gómez", "x", co.mongui.gestion.users.domain.Role.WAITER, NOW);
        when(users.findById(WAITER)).thenReturn(Optional.of(waiter));
        when(notifications.saveAndFlush(any(Notification.class))).thenAnswer(inv -> {
            Notification n = inv.getArgument(0);
            ReflectionTestUtils.setField(n, "id", 11L);
            ReflectionTestUtils.setField(n, "eventSeq", 31L);
            return n;
        });
        service = new NotificationService(notifications, commands, items, accounts, tables, users, hub,
                mock(co.mongui.gestion.accounts.application.RealtimeEvents.class),
                mock(co.mongui.gestion.options.application.ItemOptionReader.class), JsonMapper.builder().build(),
                Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static String wire(Object data) {
        return JsonMapper.builder().build().writeValueAsString(data);
    }

    @Test
    @DisplayName("item.ready: solo el mesero responsable; mesa, plato, cantidad y observación, sin precio ni importe")
    void itemReadyGoesToTheResponsibleWaiterOnly() {
        CommandItem item = new CommandItem(9L, 5L, 3L, "Trucha", UNIT_PRICE, 2, "sin sal", true, NOW);
        ReflectionTestUtils.setField(item, "id", 21L);

        service.itemReady(item, 5L);

        var event = ArgumentCaptor.forClass(StreamHub.Event.class);
        verify(hub).toUser(eq(WAITER), event.capture());
        verify(hub, never()).toRoles(any(), any());
        verifyNoMoreInteractions(hub);
        assertThat(event.getValue().name()).isEqualTo("item.ready");
        assertThat(event.getValue().id()).isEqualTo(31L);
        String wire = wire(event.getValue().data());
        assertThat(wire).contains("\"table\":4", "\"product\":\"Trucha\"", "\"quantity\":2", "\"note\":\"sin sal\"",
                "\"itemId\":21", "\"commandId\":9", "\"accountId\":5");
        assertThat(wire).doesNotContain(String.valueOf(UNIT_PRICE)).doesNotContainIgnoringCase("price")
                .doesNotContainIgnoringCase("total").doesNotContainIgnoringCase("amount")
                .doesNotContainIgnoringCase("payment");
    }

    @Test
    @DisplayName("command.complete: solo el mesero responsable; mesa y número de comanda, sin importes")
    void commandCompleteGoesToTheResponsibleWaiterOnly() {
        Command command = mock(Command.class);
        when(command.getSequence()).thenReturn(2);
        when(commands.lockById(9L)).thenReturn(Optional.of(command));
        when(items.activeStatuses(9L)).thenReturn(List.of(ItemStatus.READY, ItemStatus.READY));
        when(notifications.existsByKindAndCommandIdAndCommandItemIdIsNull(any(), anyLong())).thenReturn(false);

        service.commandProgress(9L, 5L);

        var event = ArgumentCaptor.forClass(StreamHub.Event.class);
        verify(hub).toUser(eq(WAITER), event.capture());
        verify(hub, never()).toRoles(any(), any());
        verifyNoMoreInteractions(hub);
        assertThat(event.getValue().name()).isEqualTo("command.complete");
        String wire = wire(event.getValue().data());
        assertThat(wire).contains("\"table\":4", "\"sequence\":2", "\"commandId\":9", "\"accountId\":5");
        assertThat(wire).doesNotContainIgnoringCase("price").doesNotContainIgnoringCase("total")
                .doesNotContainIgnoringCase("amount").doesNotContainIgnoringCase("payment");
    }
}
