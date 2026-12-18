package co.mongui.gestion.accounts.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.Command;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.CommandRepository;
import co.mongui.gestion.inventory.application.SaleStockService;
import co.mongui.gestion.menu.domain.Category;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/** El envío de una comanda descuenta el inventario en la misma operación (4B) y es todo o nada. */
class CommandServiceStockTest {

    private static final Instant NOW = Instant.parse("2026-12-06T18:00:00Z");
    private static final long WAITER = 2L;

    private AccountRepository accounts;
    private CommandRepository commands;
    private CommandItemRepository items;
    private ProductRepository products;
    private SaleStockService stock;
    private co.mongui.gestion.options.application.OptionSelectionService options;
    private ApplicationEventPublisher events;
    private RealtimeEvents realtime;
    private Account account;
    private CommandService service;

    @BeforeEach
    void setUp() {
        accounts = mock(AccountRepository.class);
        commands = mock(CommandRepository.class);
        items = mock(CommandItemRepository.class);
        products = mock(ProductRepository.class);
        stock = mock(SaleStockService.class);
        options = mock(co.mongui.gestion.options.application.OptionSelectionService.class);
        when(options.resolve(any())).thenAnswer(inv -> ((List<?>) inv.getArgument(0)).stream().map(r -> List.of()).toList());
        events = mock(ApplicationEventPublisher.class);
        realtime = mock(RealtimeEvents.class);
        service = new CommandService(accounts, commands, items, products, stock, options, events, realtime,
                Clock.fixed(NOW, ZoneOffset.UTC));
        account = new Account(3L, 1L, WAITER, NOW);
        ReflectionTestUtils.setField(account, "id", 10L);
        when(accounts.lockById(10L)).thenReturn(Optional.of(account));
        Command command = new Command(10L, 1, NOW, WAITER, "k");
        ReflectionTestUtils.setField(command, "id", 7L);
        when(commands.maxSequence(10L)).thenReturn(0);
        when(commands.saveAndFlush(any())).thenReturn(command);
        Category category = mock(Category.class);
        when(category.isActive()).thenReturn(true);
        Product product = mock(Product.class);
        when(product.getId()).thenReturn(5L);
        when(product.getName()).thenReturn("Sopa");
        when(product.getPrice()).thenReturn(4000L);
        when(product.isActive()).thenReturn(true);
        when(product.getCategory()).thenReturn(category);
        when(product.getKind()).thenReturn(co.mongui.gestion.menu.domain.ProductKind.DISH);
        when(products.findAllById(any())).thenReturn(List.of(product));
        when(items.saveAllAndFlush(any())).thenAnswer(inv -> {
            List<CommandItem> list = inv.getArgument(0);
            long id = 100;
            for (CommandItem i : list) {
                ReflectionTestUtils.setField(i, "id", id++);
            }
            return list;
        });
    }

    @Test
    void sendingDeductsStockForEverySavedDish() {
        service.send(10L, WAITER, "k", List.of(new CommandService.Line(5L, 2, null), new CommandService.Line(5L, 1, "sin sal")));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<SaleStockService.Sale>> captor = ArgumentCaptor.forClass(List.class);
        verify(stock).deduct(captor.capture(), org.mockito.ArgumentMatchers.eq(WAITER), org.mockito.ArgumentMatchers.eq(NOW));
        assertThat(captor.getValue()).containsExactly(new SaleStockService.Sale(100, 5, 2), new SaleStockService.Sale(101, 5, 1));
    }

    @Test
    void chosenOptionsRaiseTheFrozenPriceAndRouteTheDeductionToTheirItem() {
        var apple = new co.mongui.gestion.options.application.OptionSelectionService.Chosen(9, 1, "Sabor", "Manzana",
                500, 77L, new java.math.BigDecimal("1.000"));
        var plain = new co.mongui.gestion.options.application.OptionSelectionService.Chosen(8, 1, "Sabor", "Coca-Cola",
                0, null, java.math.BigDecimal.ONE);
        org.mockito.Mockito.doReturn(List.of(List.of(apple), List.of(plain))).when(options).resolve(any());

        service.send(10L, WAITER, "k", List.of(new CommandService.Line(5L, 1, null, List.of(9L)),
                new CommandService.Line(5L, 2, null, List.of(8L))));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<CommandItem>> saved = ArgumentCaptor.forClass(List.class);
        verify(items).saveAllAndFlush(saved.capture());
        assertThat(saved.getValue()).extracting(CommandItem::getUnitPrice).containsExactly(4500L, 4000L);
        verify(options).record(100L, List.of(apple));
        verify(options).record(101L, List.of(plain));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<SaleStockService.Sale>> sales = ArgumentCaptor.forClass(List.class);
        verify(stock).deduct(sales.capture(), anyLong(), any());
        assertThat(sales.getValue().get(0).options()).extracting(SaleStockService.OptionStock::inventoryItemId)
                .containsExactly(77L);
        assertThat(sales.getValue().get(1).options()).isEmpty();
    }

    @Test
    void invalidOptionsRejectTheWholeCommandBeforeAnythingIsSaved() {
        doThrow(BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "OPTION_REQUIRED",
                "Elige una opción de «Sabor».")).when(options).resolve(any());

        assertThatThrownBy(() -> service.send(10L, WAITER, "k", List.of(new CommandService.Line(5L, 1, null))))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> assertThat(e.getProperties()).containsEntry("code", "OPTION_REQUIRED"));

        verify(items, never()).saveAllAndFlush(any());
        verify(commands, never()).saveAndFlush(any());
        verify(stock, never()).deduct(any(), anyLong(), any());
    }

    @Test
    void whenStockFailsNoEventIsPublishedAndTheAccountIsNotTouched() {
        doThrow(BusinessException.coded(HttpStatus.CONFLICT, "INSUFFICIENT_STOCK", "No hay inventario suficiente"))
                .when(stock).deduct(any(), anyLong(), any());

        assertThatThrownBy(() -> service.send(10L, WAITER, "k", List.of(new CommandService.Line(5L, 1, null))))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> assertThat(e.getProperties()).containsEntry("code", "INSUFFICIENT_STOCK"));

        verify(events, never()).publishEvent(any(Object.class));
        verify(realtime, never()).commandCreated(anyLong(), org.mockito.ArgumentMatchers.anyInt(), any(), anyLong(), any());
        assertThat(account.getVersion()).isEqualTo(1); // la transacción se deshace; la cuenta no llegó a registrar la comanda
    }
}
