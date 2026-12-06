package co.mongui.gestion.accounts.application;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Supervisión de pedidos del administrador (Fase 7): las comandas enviadas en un rango de días de negocio con sus
 * platos, de la más reciente a la más antigua. Solo lectura. Los filtros de fecha, mesa y estado y el tope de
 * {@value #MAX_RESULTS} resultados los aplica la base de datos (se piden {@code MAX_RESULTS + 1} para saber si hubo
 * más: {@code truncated}); después, una consulta por lote de platos, cuentas, mesas y usuarios, sin una por comanda.
 * El filtro corre sobre todo el rango (hasta {@value #MAX_DAYS} días), así que el tope no oculta coincidencias.
 */
@Service
public class OrderQueryService {

    public static final int MAX_DAYS = 31;
    public static final int MAX_RESULTS = 300;

    /** Una comanda con su cuenta, su mesa, su mesero y todos sus platos. */
    public record OrderView(Command command, Account account, int tableNumber, String waiterName,
            List<CommandItem> items) {
    }

    public record Result(List<OrderView> orders, boolean truncated) {
    }

    private final CommandRepository commands;
    private final CommandItemRepository items;
    private final AccountRepository accounts;
    private final DiningTableRepository tables;
    private final AppUserRepository users;
    private final Clock clock;
    private final ZoneId businessZone;

    public OrderQueryService(CommandRepository commands, CommandItemRepository items, AccountRepository accounts,
            DiningTableRepository tables, AppUserRepository users, Clock clock, ZoneId businessZone) {
        this.commands = commands;
        this.items = items;
        this.accounts = accounts;
        this.tables = tables;
        this.users = users;
        this.clock = clock;
        this.businessZone = businessZone;
    }

    /**
     * @param from primer día (inclusivo); nulo = hoy
     * @param to último día (inclusivo); nulo = {@code from}
     * @param tableNumber número de mesa, o nulo para todas
     * @param status estado de plato: la comanda coincide si alguno de sus platos lo tiene; nulo para todos
     */
    @Transactional(readOnly = true)
    public Result search(LocalDate from, LocalDate to, Integer tableNumber, ItemStatus status) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), businessZone);
        LocalDate start = from != null ? from : today;
        LocalDate end = to != null ? to : start;
        if (end.isBefore(start)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "La fecha inicial no puede ser posterior a la final.");
        }
        if (ChronoUnit.DAYS.between(start, end) + 1 > MAX_DAYS) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "El rango admite máximo " + MAX_DAYS + " días.");
        }
        // Mesa y estado se filtran en la base de datos y se pide un resultado más que el tope: si llega, hay más.
        List<Command> fetched = commands.searchSent(start.atStartOfDay(businessZone).toInstant(),
                end.plusDays(1).atStartOfDay(businessZone).toInstant(), tableNumber == null,
                tableNumber == null ? 0 : tableNumber, status == null, status == null ? ItemStatus.PENDING : status,
                PageRequest.of(0, MAX_RESULTS + 1));
        boolean truncated = fetched.size() > MAX_RESULTS;
        List<Command> found = truncated ? fetched.subList(0, MAX_RESULTS) : fetched;
        if (found.isEmpty()) {
            return new Result(List.of(), false);
        }
        Map<Long, List<CommandItem>> byCommand = new HashMap<>();
        items.findByCommandIdInOrderByIdAsc(found.stream().map(Command::getId).toList())
                .forEach(i -> byCommand.computeIfAbsent(i.getCommandId(), k -> new java.util.ArrayList<>()).add(i));
        Map<Long, Account> accountById = accounts.findAllById(found.stream().map(Command::getAccountId).distinct().toList())
                .stream().collect(Collectors.toMap(Account::getId, a -> a));
        Map<Long, DiningTable> tableById = tables
                .findAllById(accountById.values().stream().map(Account::getTableId).distinct().toList()).stream()
                .collect(Collectors.toMap(DiningTable::getId, t -> t));
        Map<Long, AppUser> waiterById = users
                .findAllById(accountById.values().stream().map(Account::getWaiterId).distinct().toList()).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> u));

        List<OrderView> orders = found.stream().map(c -> {
            Account account = accountById.get(c.getAccountId());
            return new OrderView(c, account, tableById.get(account.getTableId()).getNumber(),
                    waiterById.get(account.getWaiterId()).getFullName(), byCommand.getOrDefault(c.getId(), List.of()));
        }).toList();
        return new Result(orders, truncated);
    }
}
