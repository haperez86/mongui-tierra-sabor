package co.mongui.gestion.accounts.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.stream.Stream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.Role;

/** Reglas de las transiciones de un plato (E5-5 y E5-6) sin base de datos. */
class ItemStatusServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-02T18:10:00Z");
    private static final long RESPONSIBLE = 2L;

    private CommandItemRepository items;
    private AccountRepository accounts;
    private ItemAlerts alerts;
    private RealtimeEvents realtime;
    private ItemStatusService service;

    @BeforeEach
    void setUp() {
        items = mock(CommandItemRepository.class);
        accounts = mock(AccountRepository.class);
        alerts = mock(ItemAlerts.class);
        realtime = mock(RealtimeEvents.class);
        service = new ItemStatusService(items, accounts, alerts, realtime, Clock.fixed(NOW, ZoneOffset.UTC));
        when(accounts.findById(10L)).thenReturn(Optional.of(new Account(1L, 1L, RESPONSIBLE, NOW)));
        when(items.findAccountId(1L)).thenReturn(Optional.of(10L));
    }

    private CommandItem register(CommandItem item) {
        ReflectionTestUtils.setField(item, "id", 1L);
        when(items.lockById(1L)).thenReturn(Optional.of(item));
        return item;
    }

    /** Plato de cocina (nace PENDING) llevado al estado pedido por sus propias transiciones. */
    private CommandItem item(ItemStatus status) {
        CommandItem item = new CommandItem(1L, 10L, 5L, "Sopa", 4000, 1, null, true, NOW);
        if (status == ItemStatus.IN_PREPARATION || status == ItemStatus.READY || status == ItemStatus.DELIVERED) {
            item.startPreparation();
        }
        if (status == ItemStatus.READY || status == ItemStatus.DELIVERED) {
            item.markReady(NOW.minusSeconds(60));
        }
        if (status == ItemStatus.DELIVERED) {
            item.markDelivered(NOW.minusSeconds(30));
        }
        return register(item);
    }

    private static void assertError(Runnable call, HttpStatus status, String code) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            assertThat(e.getProperties()).containsEntry("code", code);
        });
    }

    @Test
    @DisplayName("S3 RN-04 cocina: PENDING → IN_PREPARATION → READY, y READY deja la hora de listo")
    void kitchenAdvances() {
        CommandItem item = item(ItemStatus.PENDING);
        assertThat(service.change(1L, ItemStatus.PENDING, ItemStatus.IN_PREPARATION, 9L, Role.KITCHEN).status())
                .isEqualTo(ItemStatus.IN_PREPARATION);
        assertThat(item.getReadyAt()).isNull();
        assertThat(service.change(1L, ItemStatus.IN_PREPARATION, ItemStatus.READY, 9L, Role.KITCHEN).status())
                .isEqualTo(ItemStatus.READY);
        assertThat(item.getReadyAt()).isEqualTo(NOW);
    }

    @Test
    @DisplayName("S4 RN-05 al pasar a READY se crea la notificación en esa misma operación y se devuelve; otros pasos no")
    void readyCreatesNotification() {
        CommandItem item = item(ItemStatus.IN_PREPARATION);
        var created = new ItemAlerts.Created(77, "CREATED", 214, "Laura Mesera");
        when(alerts.itemReady(item, 10L)).thenReturn(created);
        var changed = service.change(1L, ItemStatus.IN_PREPARATION, ItemStatus.READY, 9L, Role.KITCHEN);
        assertThat(changed.notification()).isEqualTo(created);
        // E6-5: el evento de READY lleva el estado de la alerta recién creada y el mesero responsable.
        verify(realtime).itemUpdated(1L, ItemStatus.READY, new ItemAlerts.AlertState("CREATED", "Laura Mesera"));

        CommandItem pending = item(ItemStatus.PENDING);
        assertThat(service.change(1L, ItemStatus.PENDING, ItemStatus.IN_PREPARATION, 9L, Role.KITCHEN)
                .notification()).isNull();
        assertThat(pending.getStatus()).isEqualTo(ItemStatus.IN_PREPARATION);
        verify(realtime).itemUpdated(1L, ItemStatus.IN_PREPARATION, null);
    }

    @Test
    @DisplayName("T8b E6-6 el resumen de comanda se evalúa al pasar a READY y a DELIVERED, no en otros pasos ni si el cambio se rechaza")
    void evaluatesCommandSummaryOnReadyAndDelivered() {
        item(ItemStatus.PENDING);
        service.change(1L, ItemStatus.PENDING, ItemStatus.IN_PREPARATION, 9L, Role.KITCHEN);
        verify(alerts, never()).commandProgress(anyLong(), anyLong());

        item(ItemStatus.IN_PREPARATION);
        service.change(1L, ItemStatus.IN_PREPARATION, ItemStatus.READY, 9L, Role.KITCHEN);
        verify(alerts, org.mockito.Mockito.times(1)).commandProgress(1L, 10L);

        item(ItemStatus.READY);
        service.change(1L, ItemStatus.READY, ItemStatus.DELIVERED, RESPONSIBLE, Role.WAITER);
        verify(alerts, org.mockito.Mockito.times(2)).commandProgress(1L, 10L);

        item(ItemStatus.READY);
        assertError(() -> service.change(1L, ItemStatus.READY, ItemStatus.DELIVERED, 99L, Role.WAITER),
                HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE");
        assertError(() -> service.change(1L, ItemStatus.IN_PREPARATION, ItemStatus.READY, 9L, Role.KITCHEN),
                HttpStatus.CONFLICT, "STALE_STATE");
        verify(alerts, org.mockito.Mockito.times(2)).commandProgress(anyLong(), anyLong());
    }

    @Test
    @DisplayName("S4 CA-10 al entregar la notificación pasa a ATTENDED; un cambio rechazado no avisa a nadie")
    void deliveryAttendsAndRejectionsStaySilent() {
        item(ItemStatus.READY);
        service.change(1L, ItemStatus.READY, ItemStatus.DELIVERED, RESPONSIBLE, Role.WAITER);
        verify(alerts).itemDelivered(1L);

        item(ItemStatus.READY);
        assertError(() -> service.change(1L, ItemStatus.READY, ItemStatus.DELIVERED, 99L, Role.WAITER),
                HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE");
        assertError(() -> service.change(1L, ItemStatus.IN_PREPARATION, ItemStatus.READY, 9L, Role.KITCHEN),
                HttpStatus.CONFLICT, "STALE_STATE");
        verify(alerts, never()).itemReady(any(), anyLong());
        verify(realtime, org.mockito.Mockito.times(1)).itemUpdated(anyLong(), any(), any());
    }

    @Test
    @DisplayName("S3 CA-10 el responsable marca READY → DELIVERED y queda la hora de entrega")
    void responsibleDelivers() {
        CommandItem item = item(ItemStatus.READY);
        assertThat(service.change(1L, ItemStatus.READY, ItemStatus.DELIVERED, RESPONSIBLE, Role.WAITER).status())
                .isEqualTo(ItemStatus.DELIVERED);
        assertThat(item.getDeliveredAt()).isEqualTo(NOW);
    }

    @Test
    @DisplayName("S3 RP-01 otro mesero no entrega: 403 NOT_RESPONSIBLE y el plato sigue READY")
    void otherWaiterCannotDeliver() {
        CommandItem item = item(ItemStatus.READY);
        assertError(() -> service.change(1L, ItemStatus.READY, ItemStatus.DELIVERED, 99L, Role.WAITER),
                HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE");
        assertThat(item.getStatus()).isEqualTo(ItemStatus.READY);
        assertThat(item.getDeliveredAt()).isNull();
    }

    static Stream<Arguments> forbiddenTransitions() {
        return Stream.of(
                Arguments.of(ItemStatus.PENDING, ItemStatus.IN_PREPARATION, Role.WAITER),
                Arguments.of(ItemStatus.IN_PREPARATION, ItemStatus.READY, Role.WAITER),
                Arguments.of(ItemStatus.READY, ItemStatus.DELIVERED, Role.KITCHEN),
                Arguments.of(ItemStatus.READY, ItemStatus.IN_PREPARATION, Role.KITCHEN),
                Arguments.of(ItemStatus.IN_PREPARATION, ItemStatus.PENDING, Role.KITCHEN),
                Arguments.of(ItemStatus.DELIVERED, ItemStatus.READY, Role.WAITER),
                Arguments.of(ItemStatus.PENDING, ItemStatus.READY, Role.KITCHEN),
                Arguments.of(ItemStatus.PENDING, ItemStatus.DELIVERED, Role.WAITER),
                Arguments.of(ItemStatus.PENDING, ItemStatus.PENDING, Role.KITCHEN),
                Arguments.of(ItemStatus.PENDING, ItemStatus.CANCELLED, Role.KITCHEN),
                Arguments.of(ItemStatus.PENDING, ItemStatus.CANCELLED, Role.WAITER));
    }

    @ParameterizedTest
    @MethodSource("forbiddenTransitions")
    @DisplayName("S3 RN-04 DP-03 una transición que el rol no tiene → 403 TRANSITION_NOT_ALLOWED y el plato no cambia")
    void forbiddenTransition(ItemStatus from, ItemStatus to, Role role) {
        CommandItem item = item(from);
        assertError(() -> service.change(1L, from, to, RESPONSIBLE, role), HttpStatus.FORBIDDEN,
                "TRANSITION_NOT_ALLOWED");
        assertThat(item.getStatus()).isEqualTo(from);
    }

    @Test
    @DisplayName("S3 CA-06 FA-07 con from distinto del estado actual → 409 STALE_STATE y el plato no cambia")
    void staleState() {
        CommandItem item = item(ItemStatus.IN_PREPARATION);
        assertError(() -> service.change(1L, ItemStatus.PENDING, ItemStatus.IN_PREPARATION, 9L, Role.KITCHEN),
                HttpStatus.CONFLICT, "STALE_STATE");
        assertThat(item.getStatus()).isEqualTo(ItemStatus.IN_PREPARATION);

        CommandItem done = item(ItemStatus.READY);
        assertError(() -> service.change(1L, ItemStatus.IN_PREPARATION, ItemStatus.READY, 9L, Role.KITCHEN),
                HttpStatus.CONFLICT, "STALE_STATE");
        assertThat(done.getReadyAt()).isEqualTo(NOW.minusSeconds(60));
    }

    @Test
    @DisplayName("S3 plato inexistente → 404 sin código")
    void notFound() {
        when(items.findAccountId(7L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.change(7L, ItemStatus.PENDING, ItemStatus.IN_PREPARATION, 9L, Role.KITCHEN))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
                    assertThat(e.getProperties()).doesNotContainKey("code");
                });
    }

    @Test
    @DisplayName("S3 DP-02 un plato que no pasa por cocina nace READY y el mesero responsable lo entrega")
    void directItemIsDeliveredByWaiter() {
        CommandItem direct = register(new CommandItem(1L, 10L, 6L, "Jugo", 3000, 1, null, false, NOW));
        assertThat(direct.getStatus()).isEqualTo(ItemStatus.READY);
        service.change(1L, ItemStatus.READY, ItemStatus.DELIVERED, RESPONSIBLE, Role.WAITER);
        assertThat(direct.getStatus()).isEqualTo(ItemStatus.DELIVERED);
    }
}
