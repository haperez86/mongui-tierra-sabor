package co.mongui.gestion.accounts.application;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.data.domain.Page;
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
import co.mongui.gestion.options.application.ItemOptionReader;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Supervisión de pedidos del administrador (Fase 7): las comandas enviadas en un rango de días de negocio con sus
 * platos, de la más reciente a la más antigua, paginadas. Solo lectura. Los filtros de fecha, mesa y estado y la
 * paginación (página, tamaño y total) los aplica la base de datos; después, una consulta por lote de platos, cuentas,
 * mesas y usuarios de la página, sin una por comanda. El orden es total y estable (fecha de envío y id descendentes),
 * así que una comanda no se repite ni se pierde entre páginas.
 */
@Service
public class OrderQueryService {

    public static final int MAX_DAYS = 31;
    public static final int MAX_PAGE_SIZE = 50;
    public static final int DEFAULT_PAGE_SIZE = 20;

    /** Una comanda con su cuenta, su mesa, su mesero y todos sus platos. */
    public record OrderView(Command command, Account account, int tableNumber, String waiterName,
            List<CommandItem> items, Map<Long, List<ItemOptionView>> options) {

        public OrderView(Command command, Account account, int tableNumber, String waiterName, List<CommandItem> items) {
            this(command, account, tableNumber, waiterName, items, Map.of());
        }
    }

    public record Result(List<OrderView> orders, int page, int size, long totalElements, int totalPages) {
    }

    private final CommandRepository commands;
    private final CommandItemRepository items;
    private final AccountRepository accounts;
    private final DiningTableRepository tables;
    private final AppUserRepository users;
    private final ItemOptionReader itemOptions;
    private final Clock clock;
    private final ZoneId businessZone;

    public OrderQueryService(CommandRepository commands, CommandItemRepository items, AccountRepository accounts,
            DiningTableRepository tables, AppUserRepository users, ItemOptionReader itemOptions, Clock clock,
            ZoneId businessZone) {
        this.commands = commands;
        this.items = items;
        this.accounts = accounts;
        this.tables = tables;
        this.users = users;
        this.itemOptions = itemOptions;
        this.clock = clock;
        this.businessZone = businessZone;
    }

    /**
     * @param from primer día (inclusivo); nulo = hoy
     * @param to último día (inclusivo); nulo = {@code from}
     * @param tableNumber número de mesa, o nulo para todas
     * @param status estado de plato: la comanda coincide si alguno de sus platos lo tiene; nulo para todos
     * @param page página desde 0
     * @param size comandas por página, de 1 a {@value #MAX_PAGE_SIZE}
     */
    @Transactional(readOnly = true)
    public Result search(LocalDate from, LocalDate to, Integer tableNumber, ItemStatus status, int page, int size) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), businessZone);
        LocalDate start = from != null ? from : today;
        LocalDate end = to != null ? to : start;
        if (end.isBefore(start)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "La fecha inicial no puede ser posterior a la final.");
        }
        if (ChronoUnit.DAYS.between(start, end) + 1 > MAX_DAYS) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "El rango admite máximo " + MAX_DAYS + " días.");
        }
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new BusinessException(HttpStatus.BAD_REQUEST,
                    "La página debe ser 0 o más y el tamaño de 1 a " + MAX_PAGE_SIZE + ".");
        }
        if (tableNumber != null && tableNumber < 1) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "La mesa debe ser un número entero positivo.");
        }
        // Mesa y estado se filtran en la base de datos, que también pagina y cuenta.
        Page<Command> fetched = commands.searchSent(start.atStartOfDay(businessZone).toInstant(),
                end.plusDays(1).atStartOfDay(businessZone).toInstant(), tableNumber == null,
                tableNumber == null ? 0 : tableNumber, status == null, status == null ? ItemStatus.PENDING : status,
                PageRequest.of(page, size));
        List<Command> found = fetched.getContent();
        if (found.isEmpty()) {
            return new Result(List.of(), page, size, fetched.getTotalElements(), fetched.getTotalPages());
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

        Map<Long, List<ItemOptionView>> optionsByItem = itemOptions.byItems(
                byCommand.values().stream().flatMap(List::stream).map(CommandItem::getId).toList());
        List<OrderView> orders = found.stream().map(c -> {
            Account account = accountById.get(c.getAccountId());
            return new OrderView(c, account, tableById.get(account.getTableId()).getNumber(),
                    waiterById.get(account.getWaiterId()).getFullName(), byCommand.getOrDefault(c.getId(), List.of()),
                    optionsByItem);
        }).toList();
        return new Result(orders, fetched.getNumber(), fetched.getSize(), fetched.getTotalElements(), fetched.getTotalPages());
    }
}
