package co.mongui.gestion.accounts.application;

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
import java.time.ZoneOffset;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.inventory.application.SaleStockService;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.Role;

/** Reglas de cancelación de un plato (E5-7, Q1, Q4, Q6) sin base de datos. */
class ItemCancellationServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-02T18:10:00Z");
    private static final long RESPONSIBLE = 2L;
    private static final long ADMIN = 1L;

    private CommandItemRepository items;
    private AccountRepository accounts;
    private ApplicationEventPublisher events;
    private RealtimeEvents realtime;
    private ItemAlerts alerts;
    private SaleStockService stock;
    private Account account;
    private ItemCancellationService service;

    @BeforeEach
    void setUp() {
        items = mock(CommandItemRepository.class);
        accounts = mock(AccountRepository.class);
        events = mock(ApplicationEventPublisher.class);
        realtime = mock(RealtimeEvents.class);
        alerts = mock(ItemAlerts.class);
        stock = mock(SaleStockService.class);
        service = new ItemCancellationService(items, accounts, events, realtime, alerts, stock, Clock.fixed(NOW, ZoneOffset.UTC),
                org.mockito.Mockito.mock(co.mongui.gestion.payments.infrastructure.PaymentRepository.class));
        account = new Account(3L, 1L, RESPONSIBLE, NOW);
        ReflectionTestUtils.setField(account, "id", 10L);
        when(accounts.lockById(10L)).thenReturn(Optional.of(account));
        when(items.findAccountId(1L)).thenReturn(Optional.of(10L));
    }

    private CommandItem item(ItemStatus status) {
        CommandItem item = new CommandItem(7L, 10L, 5L, "Sopa", 4000, 1, null, true, NOW);
        if (status != ItemStatus.PENDING && status != ItemStatus.CANCELLED) {
            item.startPreparation();
        }
        if (status == ItemStatus.READY || status == ItemStatus.DELIVERED) {
            item.markReady(NOW.minusSeconds(60));
        }
        if (status == ItemStatus.DELIVERED) {
            item.markDelivered(NOW.minusSeconds(30));
        }
        if (status == ItemStatus.CANCELLED) {
            item.cancel(NOW.minusSeconds(30), ADMIN);
        }
        ReflectionTestUtils.setField(item, "id", 1L);
        when(items.lockById(1L)).thenReturn(Optional.of(item));
        return item;
    }

    private static void assertError(Runnable call, HttpStatus status, String code) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            assertThat(e.getProperties()).containsEntry("code", code);
        });
    }

    private void assertNothingHappened(CommandItem item, ItemStatus expected) {
        assertThat(item.getStatus()).isEqualTo(expected);
        assertThat(account.getVersion()).isEqualTo(1);
        verify(events, never()).publishEvent(any(Object.class));
        verify(stock, never()).restore(anyLong(), anyLong(), any());
        verify(realtime, never()).itemCancelled(anyLong(), anyLong(), anyLong());
    }

    @Test
    @DisplayName("S14 FA-01 el mesero responsable cancela un plato PENDING: queda quién y cuándo, sube la versión y se avisa")
    void waiterCancelsPending() {
        CommandItem item = item(ItemStatus.PENDING);
        var cancelled = service.cancel(1L, RESPONSIBLE, Role.WAITER);
        assertThat(cancelled.status()).isEqualTo(ItemStatus.CANCELLED);
        assertThat(cancelled.accountVersion()).isEqualTo(2);
        assertThat(item.getCancelledAt()).isEqualTo(NOW);
        assertThat(item.getCancelledBy()).isEqualTo(RESPONSIBLE);
        assertThat(item.subtotal()).isZero();
        verify(events).publishEvent(new ItemCancelledEvent(1L, 7L, 10L));
        verify(realtime).itemCancelled(1L, 3L, RESPONSIBLE);
        verify(alerts).commandProgress(7L, 10L); // T8b E6-6: con el plato fuera, el resumen se reevalúa
        verify(stock).restore(1L, RESPONSIBLE, NOW); // 4B: repone lo descontado al enviar
    }

    @ParameterizedTest
    @EnumSource(value = ItemStatus.class, names = { "IN_PREPARATION", "READY" })
    @DisplayName("S14 FA-01 el mesero con un plato que ya salió de PENDING → 409 REQUIRES_APPROVAL y no cambia nada")
    void waiterNeedsApproval(ItemStatus status) {
        CommandItem item = item(status);
        assertError(() -> service.cancel(1L, RESPONSIBLE, Role.WAITER), HttpStatus.CONFLICT, "REQUIRES_APPROVAL");
        assertNothingHappened(item, status);
    }

    @ParameterizedTest
    @EnumSource(value = ItemStatus.class, names = { "PENDING", "IN_PREPARATION", "READY" })
    @DisplayName("S14 S15 el administrador cancela directo en PENDING, IN_PREPARATION y READY, sin ser el responsable")
    void adminCancelsDirectly(ItemStatus status) {
        CommandItem item = item(status);
        var cancelled = service.cancel(1L, ADMIN, Role.ADMIN);
        assertThat(cancelled.status()).isEqualTo(ItemStatus.CANCELLED);
        assertThat(item.getCancelledBy()).isEqualTo(ADMIN);
        assertThat(account.getVersion()).isEqualTo(2);
        verify(realtime).itemCancelled(1L, 3L, RESPONSIBLE);
        // 4B (D2): solo un plato PENDING repone; uno ya en preparación o listo usó sus ingredientes
        if (status == ItemStatus.PENDING) {
            verify(stock).restore(1L, ADMIN, NOW);
        } else {
            verify(stock, never()).restore(anyLong(), anyLong(), any());
        }
    }

    @Test
    @DisplayName("S14 un plato de venta directa (READY de origen) lo cancela el administrador; el mesero necesita aprobación")
    void directItem() {
        CommandItem direct = new CommandItem(7L, 10L, 6L, "Jugo", 3000, 1, null, false, NOW);
        ReflectionTestUtils.setField(direct, "id", 1L);
        when(items.lockById(1L)).thenReturn(Optional.of(direct));
        assertError(() -> service.cancel(1L, RESPONSIBLE, Role.WAITER), HttpStatus.CONFLICT, "REQUIRES_APPROVAL");
        verify(stock, never()).restore(anyLong(), anyLong(), any());
        service.cancel(1L, ADMIN, Role.ADMIN);
        assertThat(direct.getStatus()).isEqualTo(ItemStatus.CANCELLED);
        verify(stock).restore(1L, ADMIN, NOW); // 4B: una bebida directa sin entregar repone
    }

    @Test
    @DisplayName("4B una bebida directa ya DELIVERED no se cancela ni repone")
    void deliveredDirectItemIsNotRestored() {
        CommandItem direct = new CommandItem(7L, 10L, 6L, "Jugo", 3000, 1, null, false, NOW);
        direct.markDelivered(NOW.minusSeconds(30));
        ReflectionTestUtils.setField(direct, "id", 1L);
        when(items.lockById(1L)).thenReturn(Optional.of(direct));
        assertError(() -> service.cancel(1L, ADMIN, Role.ADMIN), HttpStatus.FORBIDDEN, "TRANSITION_NOT_ALLOWED");
        verify(stock, never()).restore(anyLong(), anyLong(), any());
    }

    @Test
    @DisplayName("S9 RP-01 otro mesero no cancela: 403 NOT_RESPONSIBLE aunque el plato esté PENDING")
    void otherWaiter() {
        CommandItem item = item(ItemStatus.PENDING);
        assertError(() -> service.cancel(1L, 99L, Role.WAITER), HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE");
        assertNothingHappened(item, ItemStatus.PENDING);
        verify(alerts, never()).commandProgress(anyLong(), anyLong());
    }

    @ParameterizedTest
    @EnumSource(value = ItemStatus.class, names = { "DELIVERED", "CANCELLED" })
    @DisplayName("S15 Q4 Q6 un plato DELIVERED o CANCELLED no se cancela por ningún rol → 403 TRANSITION_NOT_ALLOWED")
    void notCancellable(ItemStatus status) {
        CommandItem item = item(status);
        assertError(() -> service.cancel(1L, RESPONSIBLE, Role.WAITER), HttpStatus.FORBIDDEN, "TRANSITION_NOT_ALLOWED");
        assertError(() -> service.cancel(1L, ADMIN, Role.ADMIN), HttpStatus.FORBIDDEN, "TRANSITION_NOT_ALLOWED");
        assertThat(item.getStatus()).isEqualTo(status);
        assertThat(account.getVersion()).isEqualTo(1);
        verify(events, never()).publishEvent(any(Object.class));
    }

    @Test
    @DisplayName("S15 Q1 con la cuenta en PAYMENT_REQUESTED no cancela ningún rol → 409 ACCOUNT_NOT_OPEN")
    void accountNotOpen() {
        CommandItem item = item(ItemStatus.PENDING);
        account.requestClose();
        long version = account.getVersion();
        assertError(() -> service.cancel(1L, RESPONSIBLE, Role.WAITER), HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN");
        assertError(() -> service.cancel(1L, ADMIN, Role.ADMIN), HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN");
        assertThat(item.getStatus()).isEqualTo(ItemStatus.PENDING);
        assertThat(account.getVersion()).isEqualTo(version);
        verify(events, never()).publishEvent(any(Object.class));
    }

    @Test
    @DisplayName("S14 plato inexistente → 404 sin código")
    void notFound() {
        when(items.findAccountId(9L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.cancel(9L, ADMIN, Role.ADMIN)).isInstanceOfSatisfying(BusinessException.class,
                e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
                    assertThat(e.getProperties()).doesNotContainKey("code");
                });
    }
}
