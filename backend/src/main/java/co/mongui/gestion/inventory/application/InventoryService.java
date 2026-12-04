package co.mongui.gestion.inventory.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.InventoryMovement;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryMovementRepository;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Catálogo maestro de inventario: artículos (bebidas, ingredientes, insumos), sus existencias y los movimientos
 * manuales (entrada, salida, ajuste). El menú no maneja existencias: solo vincula productos a artículos (ver
 * {@link ProductLinkService}); publicar o retirar un producto del menú nunca afecta al inventario.
 *
 * <p><b>Concurrencia:</b> cada operación sobre un artículo bloquea su fila con {@code FOR UPDATE}, lee la existencia y
 * el estado ya bloqueados, decide y escribe el movimiento y la nueva cantidad en la misma transacción; el
 * {@code CHECK} de la tabla y el {@code @Version} son la red de seguridad. Orden de bloqueos en todo el módulo:
 * producto y luego artículo (los movimientos solo bloquean el artículo), por lo que no hay interbloqueo.
 */
@Service
public class InventoryService {

    public static final int MAX_NAME = 60;
    public static final int MAX_UNIT = 20;
    public static final int MAX_REASON = 120;
    public static final long MAX_MOVEMENT = 1_000_000L;
    public static final int MAX_PAGE_SIZE = 100;

    public static final String ITEM_NOT_FOUND = "El artículo no existe.";
    public static final String DUPLICATE = "Ya existe un artículo con ese nombre.";
    public static final String ITEM_INACTIVE = "El artículo está inactivo: solo se admite un ajuste.";
    public static final String UNIT_TYPE_LOCKED =
            "El artículo ya tiene movimientos: no se puede cambiar su unidad base.";
    public static final String INSUFFICIENT = "Existencia insuficiente.";

    /** Un artículo con la cantidad de productos del menú que lo usan. */
    public record ItemView(InventoryItem item, long linkedProducts) {
    }

    /** Movimiento con el nombre del usuario ya resuelto. */
    public record MovementView(InventoryMovement movement, String userName) {
    }

    private final InventoryItemRepository items;
    private final InventoryMovementRepository movements;
    private final ProductRepository products;
    private final AppUserRepository users;
    private final Clock clock;
    private final ZoneId zone;

    public InventoryService(InventoryItemRepository items, InventoryMovementRepository movements,
            ProductRepository products, AppUserRepository users, Clock clock, ZoneId businessZone) {
        this.items = items;
        this.movements = movements;
        this.products = products;
        this.users = users;
        this.clock = clock;
        this.zone = businessZone;
    }

    /** Artículos por nombre; {@code type} y {@code active} nulos no filtran. */
    @Transactional(readOnly = true)
    public List<ItemView> list(ItemType type, Boolean active) {
        Map<Long, Long> linked = new HashMap<>();
        for (Object[] row : products.countLinkedByItem()) {
            linked.put((Long) row[0], (Long) row[1]);
        }
        return items.findAllOrdered().stream()
                .filter(i -> type == null || i.getItemType() == type)
                .filter(i -> active == null || i.isActive() == active)
                .map(i -> new ItemView(i, linked.getOrDefault(i.getId(), 0L)))
                .toList();
    }

    /** Crea un artículo con existencia 0 (el saldo inicial se registra como una entrada). */
    @Transactional
    public ItemView create(String name, ItemType itemType, UnitType unitType, String unit) {
        String cleanName = checkName(name);
        UnitType checkedUnitType = required(unitType, "Selecciona la unidad base.");
        ItemType checkedType = required(itemType, "Selecciona el tipo de artículo.");
        String label = resolveLabel(checkedUnitType, unit);
        if (items.existsByNameIgnoreCase(cleanName)) {
            throw duplicate();
        }
        InventoryItem saved = save(new InventoryItem(cleanName, checkedType, checkedUnitType, label, clock.instant()));
        return new ItemView(saved, 0);
    }

    /** Edita el artículo. La unidad base solo cambia mientras no tenga movimientos: con historial, los números ya cuentan otra cosa. */
    @Transactional
    public ItemView update(long id, String name, ItemType itemType, UnitType unitType, String unit) {
        String cleanName = checkName(name);
        UnitType checkedUnitType = required(unitType, "Selecciona la unidad base.");
        ItemType checkedType = required(itemType, "Selecciona el tipo de artículo.");
        String label = resolveLabel(checkedUnitType, unit);
        InventoryItem item = lock(id);
        if (items.existsByNameIgnoreCaseAndIdNot(cleanName, id)) {
            throw duplicate();
        }
        if (item.getUnitType() != checkedUnitType && movements.existsByItemId(id)) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "UNIT_TYPE_LOCKED", UNIT_TYPE_LOCKED);
        }
        item.edit(cleanName, checkedType, checkedUnitType, label);
        return new ItemView(save(item), products.countByInventoryItemId(id));
    }

    /** Activa o desactiva el artículo. Nunca se borra. Un artículo inactivo solo admite ajustes. */
    @Transactional
    public ItemView setActive(long id, boolean active) {
        InventoryItem item = lock(id);
        item.setActive(active);
        return new ItemView(item, products.countByInventoryItemId(id));
    }

    /**
     * Registra un movimiento manual. {@code quantity}: entrada y salida, la cantidad (mayor que 0); ajuste, el
     * conteo físico (0 o más), que se guarda como la diferencia con la existencia anterior.
     */
    @Transactional
    public MovementView move(long itemId, MovementType type, Long quantity, String reason, long userId) {
        if (type == null) {
            throw BusinessException.rule("Selecciona el tipo de movimiento.");
        }
        long amount = checkQuantity(type, quantity);
        String checkedReason = checkReason(type, reason);

        InventoryItem item = lock(itemId);
        if (!item.isActive() && type != MovementType.ADJUSTMENT) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ITEM_INACTIVE", ITEM_INACTIVE);
        }

        long onHand = item.getQuantityOnHand();
        long change = switch (type) {
            case ENTRY -> amount;
            case EXIT -> -amount;
            case ADJUSTMENT -> amount - onHand;
        };
        if (type == MovementType.EXIT && onHand + change < 0) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "INSUFFICIENT_STOCK",
                    INSUFFICIENT + " Hay " + onHand + " y se piden " + amount + ".");
        }
        if (type == MovementType.ADJUSTMENT && change == 0) {
            throw BusinessException.rule("El conteo coincide con la existencia actual: no hay nada que ajustar.");
        }
        if (onHand + change > InventoryItem.MAX_ON_HAND) {
            throw BusinessException.rule("La existencia no puede superar " + InventoryItem.MAX_ON_HAND + ".");
        }

        long after = item.apply(change);
        InventoryMovement saved = movements.saveAndFlush(
                new InventoryMovement(item, type, change, after, checkedReason, userId, clock.instant()));
        return new MovementView(saved, userName(userId));
    }

    /**
     * Historial, el más reciente primero. {@code from} y {@code to} son fechas del día de negocio, ambas inclusivas;
     * sin ellas no se acota. Tamaño de página máximo {@value #MAX_PAGE_SIZE}.
     */
    @Transactional(readOnly = true)
    public Page<MovementView> history(Long itemId, LocalDate from, LocalDate to, int page, int size) {
        if (page < 0 || size < 1) {
            throw BusinessException.rule("La página o su tamaño no son válidos.");
        }
        if (from != null && to != null && to.isBefore(from)) {
            throw BusinessException.rule("La fecha final no puede ser anterior a la inicial.");
        }
        PageRequest request = PageRequest.of(page, Math.min(size, MAX_PAGE_SIZE));
        Instant start = from == null ? Instant.parse("1970-01-01T00:00:00Z") : from.atStartOfDay(zone).toInstant();
        Instant end = to == null ? Instant.parse("9999-01-01T00:00:00Z") : to.plusDays(1).atStartOfDay(zone).toInstant();
        Page<InventoryMovement> found = itemId == null
                ? movements.search(start, end, request)
                : movements.searchByItem(itemId, start, end, request);
        Set<Long> ids = found.getContent().stream().map(InventoryMovement::getUserId).collect(Collectors.toSet());
        Map<Long, String> names = users.findAllById(ids).stream()
                .collect(Collectors.toMap(AppUser::getId, AppUser::getFullName));
        return found.map(m -> new MovementView(m, names.getOrDefault(m.getUserId(), "—")));
    }

    private InventoryItem lock(long id) {
        return items.lockById(id).orElseThrow(() -> BusinessException.notFound(ITEM_NOT_FOUND));
    }

    private InventoryItem save(InventoryItem item) {
        try {
            return items.saveAndFlush(item);
        } catch (DataIntegrityViolationException e) {
            throw duplicate();
        }
    }

    private static BusinessException duplicate() {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE", DUPLICATE);
    }

    private String userName(long userId) {
        return users.findById(userId).map(AppUser::getFullName).orElse("—");
    }

    private static <T> T required(T value, String message) {
        if (value == null) {
            throw BusinessException.rule(message);
        }
        return value;
    }

    private static String checkName(String name) {
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty() || clean.length() > MAX_NAME) {
            throw BusinessException.rule("El nombre del artículo es obligatorio (máximo " + MAX_NAME + " caracteres).");
        }
        return clean;
    }

    /** Gramos y mililitros llevan su etiqueta fija; unidades, una etiqueta libre obligatoria. */
    private static String resolveLabel(UnitType unitType, String unit) {
        if (unitType.fixedLabel() != null) {
            return unitType.fixedLabel();
        }
        String trimmed = unit == null ? "" : unit.trim();
        if (trimmed.isEmpty() || trimmed.length() > MAX_UNIT) {
            throw BusinessException.rule("La unidad es obligatoria y admite máximo " + MAX_UNIT + " caracteres.");
        }
        return trimmed;
    }

    private static long checkQuantity(MovementType type, Long quantity) {
        long min = type == MovementType.ADJUSTMENT ? 0 : 1;
        long max = type == MovementType.ADJUSTMENT ? InventoryItem.MAX_ON_HAND : MAX_MOVEMENT;
        if (quantity == null || quantity < min || quantity > max) {
            throw BusinessException.rule(type == MovementType.ADJUSTMENT
                    ? "El conteo debe ser un entero entre 0 y " + max + "."
                    : "La cantidad debe ser un entero entre 1 y " + max + ".");
        }
        return quantity;
    }

    private static String checkReason(MovementType type, String reason) {
        String trimmed = reason == null ? "" : reason.trim();
        if (trimmed.length() > MAX_REASON) {
            throw BusinessException.rule("El motivo admite máximo " + MAX_REASON + " caracteres.");
        }
        if (trimmed.isEmpty()) {
            if (type == MovementType.ADJUSTMENT) {
                throw BusinessException.rule("El motivo es obligatorio en un ajuste.");
            }
            return null;
        }
        return trimmed;
    }
}
