package co.mongui.gestion.accounts.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.Command;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.domain.ItemStatus;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.CommandRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** Supervisión de pedidos del administrador (Fase 7A) sin base de datos. */
class OrderQueryServiceTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    // 2026-12-02 20:00 en Bogotá (UTC-5)
    private static final Instant NOW = Instant.parse("2026-12-03T01:00:00Z");

    private CommandRepository commands;
    private CommandItemRepository items;
    private AccountRepository accounts;
    private DiningTableRepository tables;
    private AppUserRepository users;
    private OrderQueryService service;

    @BeforeEach
    void setUp() {
        commands = mock(CommandRepository.class);
        items = mock(CommandItemRepository.class);
        accounts = mock(AccountRepository.class);
        tables = mock(DiningTableRepository.class);
        users = mock(AppUserRepository.class);
        when(items.findByCommandIdInOrderByIdAsc(any())).thenAnswer(inv -> allItems.stream()
                .filter(i -> ((java.util.Collection<?>) inv.getArgument(0)).contains(i.getCommandId())).toList());
        when(accounts.findAllById(any())).thenAnswer(inv -> List.copyOf(accountsById.values()));
        when(tables.findAllById(any())).thenAnswer(inv -> List.copyOf(tablesById.values()));
        when(users.findAllById(any())).thenReturn(List.of(withId(new AppUser("mesero", "Mateo Ruiz", "x", Role.WAITER, NOW), 2L)));
        when(commands.searchSent(any(), any(), anyBoolean(), anyInt(), anyBoolean(), any(), any())).thenAnswer(this::database);
        service = new OrderQueryService(commands, items, accounts, tables, users, Clock.fixed(NOW, ZoneId.of("UTC")), BOGOTA);
    }

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    /** Una cuenta (mesa {@code tableNumber}) con una comanda y un plato por estado indicado. */
    private Command command(long id, long accountId, int tableNumber, ItemStatus... statuses) {
        DiningTable table = withId(new DiningTable(tableNumber, 4, NOW), 100 + tableNumber);
        Account account = withId(new Account(table.getId(), accountId, 2L, NOW), accountId);
        Command command = withId(new Command(accountId, 1, NOW, 2L, "k-" + id), id);
        List<CommandItem> list = new ArrayList<>();
        long itemId = id * 10;
        for (ItemStatus status : statuses) {
            CommandItem item = new CommandItem(id, accountId, 5L, "Sopa", 4000, 2, "sin sal", true, NOW);
            if (status != ItemStatus.PENDING && status != ItemStatus.CANCELLED) {
                item.startPreparation();
            }
            if (status == ItemStatus.READY || status == ItemStatus.DELIVERED) {
                item.markReady(NOW);
            }
            if (status == ItemStatus.DELIVERED) {
                item.markDelivered(NOW);
            }
            if (status == ItemStatus.CANCELLED) {
                item.cancel(NOW, 1L);
            }
            list.add(withId(item, itemId++));
        }
        allItems.addAll(list);
        allCommands.add(command);
        accountsById.put(accountId, account);
        tablesById.put(table.getId(), table);
        return command;
    }

    /**
     * Doble de la base de datos: aplica a los datos de la prueba lo que la consulta real hace en SQL (rango, mesa,
     * estado, orden y tamaño de página). Sirve para comprobar que el servicio PIDE lo correcto y arma bien la
     * respuesta; que el JPQL haga lo mismo en PostgreSQL solo lo prueba una base real.
     */
    private List<Command> database(org.mockito.invocation.InvocationOnMock inv) {
        Instant from = inv.getArgument(0);
        Instant to = inv.getArgument(1);
        boolean anyTable = inv.getArgument(2);
        int table = inv.getArgument(3);
        boolean anyStatus = inv.getArgument(4);
        ItemStatus status = inv.getArgument(5);
        org.springframework.data.domain.Pageable page = inv.getArgument(6);
        return allCommands.stream()
                .filter(c -> !sentAt(c).isBefore(from) && sentAt(c).isBefore(to))
                .filter(c -> anyTable || tablesById.get(accountsById.get(c.getAccountId()).getTableId()).getNumber() == table)
                .filter(c -> anyStatus || allItems.stream().anyMatch(i -> i.getCommandId().equals(c.getId()) && i.getStatus() == status))
                .sorted(java.util.Comparator.comparing(OrderQueryServiceTest::sentAt).thenComparing(Command::getId).reversed())
                .limit(page.getPageSize()).toList();
    }

    private static Instant sentAt(Command c) {
        return c.getSentAt();
    }

    private final List<CommandItem> allItems = new ArrayList<>();
    private final List<Command> allCommands = new ArrayList<>();
    private final java.util.Map<Long, Account> accountsById = new java.util.LinkedHashMap<>();
    private final java.util.Map<Long, DiningTable> tablesById = new java.util.LinkedHashMap<>();

    @Test
    @DisplayName("sin fechas consulta el día de hoy de negocio [00:00, 24:00) en Bogotá, no el día UTC")
    void defaultsToTodayInTheBusinessZone() {
        service.search(null, null, null, null);

        var from = ArgumentCaptor.forClass(Instant.class);
        var to = ArgumentCaptor.forClass(Instant.class);
        verify(commands).searchSent(from.capture(), to.capture(), eq(true), anyInt(), eq(true), any(), any());
        // hoy es 2 de diciembre en Bogotá aunque en UTC ya sea 3
        assertThat(from.getValue()).isEqualTo(LocalDate.of(2026, 12, 2).atStartOfDay(BOGOTA).toInstant());
        assertThat(to.getValue()).isEqualTo(LocalDate.of(2026, 12, 3).atStartOfDay(BOGOTA).toInstant());
    }

    @Test
    @DisplayName("devuelve la comanda con mesa, mesero, cuenta y todos sus platos, sin consultas por comanda")
    void returnsCommandWithItsDishes() {
        command(1, 20, 4, ItemStatus.PENDING, ItemStatus.READY);

        var result = service.search(null, null, null, null);

        assertThat(result.truncated()).isFalse();
        assertThat(result.orders()).hasSize(1);
        var order = result.orders().get(0);
        assertThat(order.tableNumber()).isEqualTo(4);
        assertThat(order.waiterName()).isEqualTo("Mateo Ruiz");
        assertThat(order.items()).extracting(CommandItem::getStatus).containsExactly(ItemStatus.PENDING, ItemStatus.READY);
        verify(items).findByCommandIdInOrderByIdAsc(any());
    }

    @Test
    @DisplayName("filtra por mesa")
    void filtersByTable() {
        command(1, 20, 4, ItemStatus.PENDING);
        command(2, 21, 7, ItemStatus.PENDING);

        assertThat(service.search(null, null, 7, null).orders()).extracting(o -> o.command().getId()).containsExactly(2L);
        assertThat(service.search(null, null, 9, null).orders()).isEmpty();
    }

    @Test
    @DisplayName("filtra por estado: la comanda coincide si alguno de sus platos lo tiene")
    void filtersByDishStatus() {
        command(1, 20, 4, ItemStatus.DELIVERED, ItemStatus.READY);
        command(2, 21, 5, ItemStatus.PENDING);

        assertThat(service.search(null, null, null, ItemStatus.READY).orders()).extracting(o -> o.command().getId())
                .containsExactly(1L);
        assertThat(service.search(null, null, null, ItemStatus.CANCELLED).orders()).isEmpty();
    }

    @Test
    @DisplayName("la fecha inicial no puede ser posterior a la final: 400 sin consultar")
    void rejectsInvertedRange() {
        assertThatThrownBy(() -> service.search(LocalDate.of(2026, 12, 5), LocalDate.of(2026, 12, 1), null, null))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        verifyNoInteractions(commands);
    }

    @Test
    @DisplayName("el rango admite 31 días y rechaza 32")
    void limitsTheRange() {
        service.search(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null);
        verify(commands).searchSent(any(), any(), anyBoolean(), anyInt(), anyBoolean(), any(), any());

        assertThatThrownBy(() -> service.search(LocalDate.of(2026, 12, 1), LocalDate.of(2027, 1, 1), null, null))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    @DisplayName("sin comandas no consulta platos ni cuentas")
    void emptyRangeSkipsTheRestOfTheQueries() {
        org.mockito.Mockito.doReturn(List.of()).when(commands).searchSent(any(), any(), anyBoolean(), anyInt(), anyBoolean(), any(), any());

        var result = service.search(null, null, null, null);

        assertThat(result.orders()).isEmpty();
        verifyNoInteractions(items, accounts, tables, users);
    }

    @Test
    @DisplayName("la consulta recibe los filtros y pide como máximo 301 filas, nunca todo el rango")
    void asksTheDatabaseForFiltersAndAPageOfTop301() {
        service.search(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 2), 7, ItemStatus.READY);

        var from = ArgumentCaptor.forClass(Instant.class);
        var to = ArgumentCaptor.forClass(Instant.class);
        var page = ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        verify(commands).searchSent(from.capture(), to.capture(), eq(false), eq(7), eq(false), eq(ItemStatus.READY), page.capture());
        assertThat(from.getValue()).isEqualTo(LocalDate.of(2026, 12, 1).atStartOfDay(BOGOTA).toInstant());
        assertThat(to.getValue()).isEqualTo(LocalDate.of(2026, 12, 3).atStartOfDay(BOGOTA).toInstant());
        assertThat(page.getValue().getPageNumber()).isZero();
        assertThat(page.getValue().getPageSize()).isEqualTo(OrderQueryService.MAX_RESULTS + 1);
    }

    @Test
    @DisplayName("exactamente 300 coincidencias: se devuelven las 300 y truncated es falso")
    void exactlyTheLimitIsNotTruncated() {
        for (int i = 1; i <= OrderQueryService.MAX_RESULTS; i++) {
            command(i, 20, 4, ItemStatus.PENDING);
        }

        var result = service.search(null, null, null, null);

        assertThat(result.orders()).hasSize(OrderQueryService.MAX_RESULTS);
        assertThat(result.truncated()).isFalse();
    }

    @Test
    @DisplayName("más de 300 coincidencias: devuelve las 300 más recientes y lo indica con truncated")
    void flagsTruncatedResults() {
        for (int i = 1; i <= OrderQueryService.MAX_RESULTS + 5; i++) {
            command(i, 20, 4, ItemStatus.PENDING);
        }

        var result = service.search(null, null, null, null);

        assertThat(result.orders()).hasSize(OrderQueryService.MAX_RESULTS);
        assertThat(result.truncated()).isTrue();
        // con el mismo instante de envío desempata el id descendente: se descartan las más antiguas
        assertThat(result.orders().get(0).command().getId()).isEqualTo((long) OrderQueryService.MAX_RESULTS + 5);
        assertThat(result.orders()).extracting(o -> o.command().getId()).doesNotContain(1L, 5L);
    }

    @Test
    @DisplayName("mesa y estado se combinan, y una comanda con varios platos del estado pedido aparece una sola vez")
    void combinedFiltersReturnEachCommandOnce() {
        command(1, 20, 4, ItemStatus.READY, ItemStatus.READY, ItemStatus.PENDING);
        command(2, 21, 4, ItemStatus.PENDING);
        command(3, 22, 7, ItemStatus.READY);

        var result = service.search(null, null, 4, ItemStatus.READY);

        assertThat(result.orders()).extracting(o -> o.command().getId()).containsExactly(1L);
        assertThat(result.orders().get(0).items()).hasSize(3);
    }

    @Test
    @DisplayName("el orden es de la más reciente a la más antigua")
    void ordersNewestFirst() {
        command(1, 20, 4, ItemStatus.PENDING);
        command(2, 21, 5, ItemStatus.PENDING);
        command(3, 22, 6, ItemStatus.PENDING);

        assertThat(service.search(null, null, null, null).orders()).extracting(o -> o.command().getId())
                .containsExactly(3L, 2L, 1L);
    }

    @Test
    @DisplayName("sin coincidencias devuelve vacío y no truncado")
    void noMatchesIsEmpty() {
        command(1, 20, 4, ItemStatus.PENDING);

        var result = service.search(null, null, 9, null);

        assertThat(result.orders()).isEmpty();
        assertThat(result.truncated()).isFalse();
    }
}
