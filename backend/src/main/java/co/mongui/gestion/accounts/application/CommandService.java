package co.mongui.gestion.accounts.application;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.context.ApplicationEventPublisher;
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
import co.mongui.gestion.inventory.application.SaleStockService;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.ProductKind;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.options.application.OptionSelectionService;
import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Envío de comandas. Toda la comanda entra o ninguna (sin efectos parciales). La fila de la cuenta se bloquea
 * (FOR UPDATE): las comandas simultáneas de una cuenta se serializan, las dos son válidas y reciben números de
 * secuencia distintos (CA-12, FA-07). Nombre y precio de cada plato se congelan al enviar (RN-08).
 *
 * <p>Fase 4B: en la misma transacción se descuenta el inventario de los platos ({@link SaleStockService}); si algún
 * artículo no alcanza o está inactivo, se rechaza la comanda completa y no queda ni la comanda ni descuento alguno.
 * Orden de bloqueos: cuenta, productos y artículos (ascendente de id).
 */
@Service
public class CommandService {

    public static final int NOTE_MAX = 140;
    public static final String NOTE_TOO_LONG = "La observación no puede superar " + NOTE_MAX + " caracteres.";
    public static final String PRODUCT_NOT_FOUND = "El producto no existe.";
    public static final String PRODUCT_NOT_AVAILABLE = "El producto ya no está en la carta.";

    /** Plato pedido: producto, cantidad, observación opcional y ids de las opciones elegidas (puede ser nulo). */
    public record Line(Long productId, int quantity, String note, List<Long> optionIds) {

        public Line(Long productId, int quantity, String note) {
            this(productId, quantity, note, null);
        }
    }

    /** Comanda creada: su número, la versión de la cuenta resultante y el estado inicial de cada plato (en orden). */
    public record Sent(long commandId, int sequence, long accountVersion, List<SentItem> items) {
    }

    public record SentItem(long id, String status) {
    }

    private final AccountRepository accounts;
    private final CommandRepository commands;
    private final CommandItemRepository items;
    private final ProductRepository products;
    private final SaleStockService stock;
    private final OptionSelectionService options;
    private final ApplicationEventPublisher events;
    private final RealtimeEvents realtime;
    private final Clock clock;

    public CommandService(AccountRepository accounts, CommandRepository commands, CommandItemRepository items,
            ProductRepository products, SaleStockService stock, OptionSelectionService options,
            ApplicationEventPublisher events, RealtimeEvents realtime, Clock clock) {
        this.accounts = accounts;
        this.commands = commands;
        this.items = items;
        this.products = products;
        this.stock = stock;
        this.options = options;
        this.events = events;
        this.realtime = realtime;
        this.clock = clock;
    }

    /**
     * Envía una comanda a la cuenta.
     *
     * @throws BusinessException 404 cuenta o producto inexistente; 403 {@code NOT_RESPONSIBLE}; 409
     *     {@code ACCOUNT_NOT_OPEN}; 400 {@code NOTE_TOO_LONG}; 422 producto fuera de la carta; 409 {@code INSUFFICIENT_STOCK} o
     *     {@code ITEM_INACTIVE} (inventario)
     */
    @Transactional
    public Sent send(long accountId, long userId, String idempotencyKey, List<Line> lines) {
        Account account = accounts.lockById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        if (!account.isResponsible(userId)) {
            throw BusinessException.coded(HttpStatus.FORBIDDEN, "NOT_RESPONSIBLE", AccountService.NOT_RESPONSIBLE);
        }
        if (account.getStatus() != AccountStatus.OPEN) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ACCOUNT_NOT_OPEN", AccountService.NOT_OPEN);
        }
        List<String> notes = new ArrayList<>();
        for (Line line : lines) {
            notes.add(normalizedNote(line.note()));
        }
        Map<Long, Product> byId = loadProducts(lines);
        // Opciones: se validan todas antes de crear nada (todo o nada) y se congelan junto con el precio.
        List<List<OptionSelectionService.Chosen>> chosen = options.resolve(lines.stream()
                .map(l -> new OptionSelectionService.Request(l.productId(), l.optionIds())).toList());

        Instant now = clock.instant();
        Command command = commands.saveAndFlush(new Command(accountId, commands.maxSequence(accountId) + 1, now,
                userId, idempotencyKey));
        List<CommandItem> created = new ArrayList<>();
        for (int i = 0; i < lines.size(); i++) {
            Line line = lines.get(i);
            Product product = byId.get(line.productId());
            // El precio congelado incluye los recargos de las opciones (la historia no cambia si se edita el menú).
            created.add(new CommandItem(command.getId(), accountId, product.getId(), product.getName(),
                    product.getPrice() + OptionSelectionService.surcharge(chosen.get(i)), line.quantity(),
                    notes.get(i), product.getKind() == ProductKind.DISH, now));
        }
        List<CommandItem> saved = items.saveAllAndFlush(created);
        List<SaleStockService.Sale> sales = new ArrayList<>();
        Map<Long, List<ItemOptionView>> shown = new HashMap<>();
        for (int i = 0; i < saved.size(); i++) {
            CommandItem item = saved.get(i);
            List<OptionSelectionService.Chosen> mine = chosen.get(i);
            options.record(item.getId(), mine);
            shown.put(item.getId(), mine.stream()
                    .map(c -> new ItemOptionView(c.groupName(), c.name(), c.extraPrice())).toList());
            sales.add(new SaleStockService.Sale(item.getId(), item.getProductId(), item.getQuantity(), mine.stream()
                    .filter(c -> c.inventoryItemId() != null)
                    .map(c -> new SaleStockService.OptionStock(c.inventoryItemId(), c.unitsPerSale(), c.name())).toList()));
        }
        stock.deduct(sales, userId, now);
        account.registerCommand();

        events.publishEvent(new CommandSentEvent(command.getId(), accountId, saved.stream()
                .map(i -> new CommandSentEvent.Item(i.getId(), i.getProductId(), i.getQuantity(), shown.get(i.getId())))
                .toList()));
        realtime.commandCreated(command.getId(), command.getSequence(), now, account.getTableId(),
                saved.stream().filter(CommandItem::isRoutesToKitchen).toList());
        return new Sent(command.getId(), command.getSequence(), account.getVersion(), saved.stream()
                .map(i -> new SentItem(i.getId(), i.getStatus().name())).toList());
    }

    /** La observación es opcional: en blanco equivale a ninguna; hasta 140 caracteres (contados como la base). */
    private static String normalizedNote(String note) {
        if (note == null || note.isBlank()) {
            return null;
        }
        String trimmed = note.strip();
        if (trimmed.codePointCount(0, trimmed.length()) > NOTE_MAX) {
            throw BusinessException.coded(HttpStatus.BAD_REQUEST, "NOTE_TOO_LONG", NOTE_TOO_LONG);
        }
        return trimmed;
    }

    /** Todos los productos deben existir y estar publicados (activos y de una categoría activa). */
    private Map<Long, Product> loadProducts(List<Line> lines) {
        List<Long> ids = lines.stream().map(Line::productId).distinct().toList();
        Map<Long, Product> byId = new HashMap<>();
        products.findAllById(ids).forEach(p -> byId.put(p.getId(), p));
        for (Long id : ids) {
            Product product = byId.get(id);
            if (product == null) {
                throw BusinessException.notFound(PRODUCT_NOT_FOUND);
            }
            if (!product.isActive() || !product.getCategory().isActive()) {
                throw BusinessException.rule(PRODUCT_NOT_AVAILABLE);
            }
        }
        return byId;
    }
}
