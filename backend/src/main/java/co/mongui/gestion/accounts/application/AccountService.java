package co.mongui.gestion.accounts.application;

import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import java.time.Clock;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.AccountStatus;
import co.mongui.gestion.accounts.domain.Command;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.accounts.infrastructure.CommandRepository;
import co.mongui.gestion.options.application.ItemOptionReader;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.application.TableService;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Cuentas de las mesas: abrir (el mesero que abre queda como responsable), listar y consultar. La mesa se bloquea
 * (FOR UPDATE) al abrir: dos aperturas simultáneas se serializan y la segunda recibe {@code TABLE_OCCUPIED}; el índice
 * único parcial de la base queda como defensa final.
 */
@Service
public class AccountService {

    public static final String NOT_FOUND = "La cuenta no existe.";
    public static final String NOT_RESPONSIBLE = "Solo el mesero responsable puede operar esta cuenta.";
    public static final String TABLE_INACTIVE = "La mesa está desactivada.";
    public static final String NOT_OPEN = "La cuenta no está abierta: no admite esta operación.";
    public static final String NOT_REOPENABLE = "Solo se puede reabrir una cuenta con el cierre solicitado.";

    /** Estados que se listan cuando la consulta no indica ninguno: las cuentas vivas. */
    static final Set<AccountStatus> DEFAULT_STATUSES = EnumSet.of(AccountStatus.OPEN,
            AccountStatus.PAYMENT_REQUESTED);

    /** Cuenta con el número de mesa, el nombre del responsable y el total cobrable (sin platos cancelados). */
    public record View(Account account, int tableNumber, String waiterName, long total, long paid) {

        public View(Account account, int tableNumber, String waiterName, long total) {
            this(account, tableNumber, waiterName, total, 0);
        }

        /** Saldo por cobrar: total menos abonos activos. */
        public long balance() {
            return total - paid;
        }
    }

    /** Detalle: la cuenta y sus comandas con sus platos y, por plato, las opciones elegidas (congeladas). */
    public record Detail(View view, List<CommandView> commands, Map<Long, List<ItemOptionView>> options) {

        public Detail(View view, List<CommandView> commands) {
            this(view, commands, Map.of());
        }
    }

    public record CommandView(Command command, List<CommandItem> items) {
    }

    private final AccountRepository accounts;
    private final CommandRepository commands;
    private final CommandItemRepository items;
    private final DiningTableRepository tables;
    private final AppUserRepository users;
    private final ItemOptionReader itemOptions;
    private final Clock clock;

    public AccountService(AccountRepository accounts, CommandRepository commands, CommandItemRepository items,
            DiningTableRepository tables, AppUserRepository users, ItemOptionReader itemOptions, Clock clock, PaymentRepository payments) {
        this.accounts = accounts;
        this.commands = commands;
        this.items = items;
        this.tables = tables;
        this.users = users;
        this.itemOptions = itemOptions;
        this.clock = clock;
        this.payments = payments;
    }

    private final PaymentRepository payments;

    /** Abre la cuenta de una mesa libre; quien la abre queda como responsable. */
    @Transactional
    public View open(long tableId, long waiterId) {
        DiningTable table = tables.lockById(tableId).orElseThrow(() -> BusinessException.notFound(TableService.NOT_FOUND));
        if (!table.isActive()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "TABLE_INACTIVE", TABLE_INACTIVE);
        }
        accounts.findNotClosedByTable(tableId).ifPresent(existing -> {
            throw occupied(table, existing);
        });
        Account account = new Account(tableId, accounts.nextTicketNumber(), waiterId, clock.instant());
        try {
            account = accounts.saveAndFlush(account);
        } catch (DataIntegrityViolationException e) {
            // Solo ocurre si alguien se saltó el bloqueo de la mesa: ganó el índice único parcial.
            throw BusinessException.coded(HttpStatus.CONFLICT, "TABLE_OCCUPIED",
                    "La mesa " + table.getNumber() + " ya tiene una cuenta abierta.");
        }
        return view(account, table, 0);
    }

    /**
     * El mesero responsable solicita el cierre: {@code OPEN → PAYMENT_REQUESTED}. Desde ese momento la cuenta no admite
     * comandas (RN-03) y la mesa sigue ocupada hasta que haya cobro (S9). Bloquea la fila de la cuenta, así que se
     * serializa con comandas y cancelaciones.
     *
     * @throws BusinessException 403 {@code NOT_RESPONSIBLE}; 409 {@code ACCOUNT_NOT_OPEN} si no está {@code OPEN}
     */
    @Transactional
    public View requestClose(long id, long userId) {
        Account account = lockResponsible(id, userId);
        if (account.getStatus() != AccountStatus.OPEN) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", NOT_OPEN);
        }
        account.requestClose();
        return viewOf(account);
    }

    /**
     * El mesero responsable reabre: {@code PAYMENT_REQUESTED → OPEN}. Sobre una cuenta en otro estado no existe esa
     * transición: {@code 403 TRANSITION_NOT_ALLOWED} (el mismo criterio que la cancelación de un plato sin
     * transición posible, S16).
     */
    @Transactional
    public View reopen(long id, long userId) {
        Account account = lockResponsible(id, userId);
        if (account.getStatus() != AccountStatus.PAYMENT_REQUESTED) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "TRANSITION_NOT_ALLOWED", NOT_REOPENABLE);
        }
        account.reopen();
        return viewOf(account);
    }

    /** La cuenta bloqueada (FOR UPDATE), solo si la opera su responsable. */
    private Account lockResponsible(long id, long userId) {
        Account account = accounts.lockById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
        if (!account.isResponsible(userId)) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE", NOT_RESPONSIBLE);
        }
        return account;
    }

    private View viewOf(Account account) {
        DiningTable table = tables.findById(account.getTableId()).orElseThrow();
        long total = items.findByAccountIdOrderByIdAsc(account.getId()).stream().mapToLong(CommandItem::subtotal).sum();
        return view(account, table, total, payments.activeTotal(account.getId()));
    }

    /** Cuentas en esos estados (por omisión las vivas). El mesero ve solo las suyas; cajero y administrador, todas. */
    @Transactional(readOnly = true)
    public List<View> list(Collection<AccountStatus> statuses, Long onlyWaiterId) {
        Set<AccountStatus> wanted = statuses == null || statuses.isEmpty() ? DEFAULT_STATUSES : EnumSet.copyOf(statuses);
        List<Account> found = onlyWaiterId == null ? accounts.findByStatuses(wanted)
                : accounts.findByWaiterAndStatuses(onlyWaiterId, wanted);
        Map<Long, Long> totals = totals(found.stream().map(Account::getId).toList());
        Map<Long, Long> paid = found.isEmpty() ? Map.of()
                : payments.activeTotals(found.stream().map(Account::getId).toList()).stream()
                        .collect(Collectors.toMap(row -> (Long) row[0], row -> (Long) row[1]));
        Map<Long, DiningTable> tableById = tables.findAllById(found.stream().map(Account::getTableId).distinct().toList())
                .stream().collect(Collectors.toMap(DiningTable::getId, t -> t));
        Map<Long, AppUser> waiterById = users.findAllById(found.stream().map(Account::getWaiterId).distinct().toList())
                .stream().collect(Collectors.toMap(AppUser::getId, u -> u));
        return found.stream().map(a -> new View(a, tableById.get(a.getTableId()).getNumber(),
                waiterById.get(a.getWaiterId()).getFullName(), totals.getOrDefault(a.getId(), 0L),
                paid.getOrDefault(a.getId(), 0L))).toList();
    }

    /** Detalle de una cuenta. El mesero solo consulta las suyas ({@code 403 NOT_RESPONSIBLE}). */
    @Transactional(readOnly = true)
    public Detail detail(long id, long userId, boolean waiterOnlyOwn) {
        Account account = accounts.findById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
        if (waiterOnlyOwn && !account.isResponsible(userId)) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE", NOT_RESPONSIBLE);
        }
        List<CommandItem> all = items.findByAccountIdOrderByIdAsc(id);
        Map<Long, List<CommandItem>> byCommand = new HashMap<>();
        all.forEach(i -> byCommand.computeIfAbsent(i.getCommandId(), k -> new java.util.ArrayList<>()).add(i));
        // Una comanda sin platos activos (todos cancelados, p. ej. por una corrección) ya no se muestra.
        List<CommandView> commandViews = commands.findByAccountIdOrderBySequenceAsc(id).stream()
                .filter(c -> byCommand.getOrDefault(c.getId(), List.of()).stream()
                        .anyMatch(i -> i.getStatus() != co.mongui.gestion.accounts.domain.ItemStatus.CANCELLED))
                .map(c -> new CommandView(c, byCommand.getOrDefault(c.getId(), List.of()))).toList();
        DiningTable table = tables.findById(account.getTableId()).orElseThrow();
        long total = all.stream().mapToLong(CommandItem::subtotal).sum();
        return new Detail(view(account, table, total, payments.activeTotal(id)), commandViews,
                itemOptions.byItems(all.stream().map(CommandItem::getId).toList()));
    }

    private View view(Account account, DiningTable table, long total) {
        return view(account, table, total, 0);
    }

    private View view(Account account, DiningTable table, long total, long paid) {
        return new View(account, table.getNumber(), waiterName(account.getWaiterId()), total, paid);
    }

    private String waiterName(Long waiterId) {
        return users.findById(waiterId).map(AppUser::getFullName).orElse("");
    }

    private Map<Long, Long> totals(List<Long> accountIds) {
        if (accountIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, Long> totals = new HashMap<>();
        items.totalsByAccount(accountIds).forEach(row -> totals.put((Long) row[0], ((Number) row[1]).longValue()));
        return totals;
    }

    private BusinessException occupied(DiningTable table, Account existing) {
        String name = waiterName(existing.getWaiterId());
        return new BusinessException(HttpStatus.CONFLICT, "La mesa " + table.getNumber() + " la atiende " + name,
                Map.of("code", "TABLE_OCCUPIED", "waiter", name));
    }
}
