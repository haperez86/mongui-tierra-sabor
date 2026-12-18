package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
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

import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.InventoryItemPresentation;
import co.mongui.gestion.inventory.domain.InventoryMovement;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.inventory.domain.ReasonCode;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.inventory.infrastructure.InventoryItemPresentationRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryMovementRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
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
    public static final String COUNT_STALE = "El inventario cambió mientras contabas.";
    public static final String PRESENTATION_NOT_FOUND = "La presentación no existe.";
    public static final String PRESENTATION_INACTIVE = "La presentación está desactivada.";

    /** Un artículo con la cantidad de productos del menú que lo usan. */
    public record ItemView(InventoryItem item, long linkedProducts) {
    }

    /** Movimiento con el nombre del usuario ya resuelto. */
    public record MovementView(InventoryMovement movement, String userName) {
    }

    /**
     * Petición de un movimiento. {@code quantity}: entrada y salida (o número de presentaciones con
     * {@code presentationId}). Conteo físico ({@code ADJUSTMENT}): {@code expectedBefore}, la existencia que el cliente
     * veía, y {@code counted}, lo contado; nunca una diferencia. {@code unit} aplica a todas las cantidades.
     */
    public record MovementCommand(MovementType type, BigDecimal quantity, BigDecimal expectedBefore,
            BigDecimal counted, InputUnit unit, Long presentationId, ReasonCode reasonCode, String reason) {
    }

    private final InventoryItemRepository items;
    private final InventoryMovementRepository movements;
    private final InventoryItemPresentationRepository presentations;
    private final RecipeLineRepository recipeLines;
    private final UnitConversion conversion;
    private final ProductRepository products;
    private final AppUserRepository users;
    private final Clock clock;
    private final ZoneId zone;

    public InventoryService(InventoryItemRepository items, InventoryMovementRepository movements,
            InventoryItemPresentationRepository presentations, RecipeLineRepository recipeLines,
            UnitConversion conversion, ProductRepository products, AppUserRepository users, Clock clock,
            ZoneId businessZone) {
        this.items = items;
        this.movements = movements;
        this.presentations = presentations;
        this.recipeLines = recipeLines;
        this.conversion = conversion;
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
    public ItemView create(String name, ItemType itemType, UnitType unitType, String unit, BigDecimal minStock,
            InputUnit minStockUnit) {
        String cleanName = checkName(name);
        UnitType checkedUnitType = required(unitType, "Selecciona la unidad base.");
        ItemType checkedType = required(itemType, "Selecciona el tipo de artículo.");
        String label = resolveLabel(checkedUnitType, unit);
        UnitConversion.checkFormat(minStock);
        BigDecimal min = minStockBase(checkedUnitType, minStock, minStockUnit);
        if (items.existsByNameIgnoreCase(cleanName)) {
            throw duplicate();
        }
        InventoryItem saved = save(
                new InventoryItem(cleanName, checkedType, checkedUnitType, label, min, clock.instant()));
        return new ItemView(saved, 0);
    }

    /** Edita el artículo. La unidad base solo cambia mientras no tenga movimientos: con historial, los números ya cuentan otra cosa. */
    @Transactional
    public ItemView update(long id, String name, ItemType itemType, UnitType unitType, String unit,
            BigDecimal minStock, InputUnit minStockUnit) {
        String cleanName = checkName(name);
        UnitType checkedUnitType = required(unitType, "Selecciona la unidad base.");
        ItemType checkedType = required(itemType, "Selecciona el tipo de artículo.");
        String label = resolveLabel(checkedUnitType, unit);
        UnitConversion.checkFormat(minStock);
        InventoryItem item = lock(id);
        if (items.existsByNameIgnoreCaseAndIdNot(cleanName, id)) {
            throw duplicate();
        }
        if (item.getUnitType() != checkedUnitType && unitTypeInUse(id)) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "UNIT_TYPE_LOCKED", UNIT_TYPE_LOCKED);
        }
        item.edit(cleanName, checkedType, checkedUnitType, label,
                minStockBase(checkedUnitType, minStock, minStockUnit));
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
     * Registra un movimiento manual: entrada, salida o conteo físico.
     *
     * <p>Primero se valida lo que no depende del artículo (campos del tipo, motivo, formato de las cantidades). Luego se
     * <b>bloquea el artículo</b> y, bajo ese bloqueo, se convierten las cantidades, se compara la existencia actual
     * y se escribe el movimiento. En un conteo, si la existencia actual no es {@code expectedBefore} se responde
     * {@code 409 COUNT_STALE} y no se registra nada.
     */
    @Transactional
    public MovementView move(long itemId, MovementCommand c, long userId) {
        MovementType type = required(c.type(), "Selecciona el tipo de movimiento.");
        if (type.isSystem()) {
            throw BusinessException.rule("Los movimientos de venta los registra el sistema, no se crean a mano.");
        }
        checkFields(type, c);
        ReasonCode reasonCode = required(c.reasonCode(), "Selecciona el motivo del movimiento.");
        if (!reasonCode.allowedFor(type)) {
            throw BusinessException.rule("El motivo seleccionado no corresponde a este tipo de movimiento.");
        }
        String reason = checkReason(type, c.reason());
        UnitConversion.checkFormat(c.quantity());
        UnitConversion.checkFormat(c.expectedBefore());
        UnitConversion.checkFormat(c.counted());

        InventoryItem item = lock(itemId);
        if (!item.isActive() && type != MovementType.ADJUSTMENT) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ITEM_INACTIVE", ITEM_INACTIVE);
        }

        BigDecimal onHand = item.getQuantityOnHand();
        BigDecimal change;
        BigDecimal inputQuantity = null;
        String inputLabel = null;
        if (type == MovementType.ADJUSTMENT) {
            BigDecimal expected = conversion.toBase(item.getUnitType(), c.expectedBefore(), c.unit(),
                    InventoryItem.MAX_ON_HAND, true);
            BigDecimal counted = conversion.toBase(item.getUnitType(), c.counted(), c.unit(), InventoryItem.MAX_ON_HAND,
                    true);
            if (onHand.compareTo(expected) != 0) {
                throw new BusinessException(HttpStatus.CONFLICT, COUNT_STALE,
                        Map.of("code", "COUNT_STALE", "currentQuantity", UnitConversion.normalized(onHand),
                                "expectedBefore", UnitConversion.normalized(expected)));
            }
            change = counted.subtract(expected);
            if (change.signum() == 0) {
                throw BusinessException.rule("El conteo coincide con la existencia actual: no hay nada que ajustar.");
            }
            if (c.unit() != null) {
                inputQuantity = UnitConversion.normalized(c.counted());
                inputLabel = UnitConversion.label(c.unit(), item.getUnit());
            }
        } else {
            EntryAmount entry = entryAmount(item, c.quantity(), c.unit(), c.presentationId());
            BigDecimal amount = entry.baseQuantity();
            inputQuantity = entry.inputQuantity();
            inputLabel = entry.inputLabel();
            change = type == MovementType.ENTRY ? amount : amount.negate();
        }

        if (type == MovementType.EXIT && onHand.add(change).signum() < 0) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "INSUFFICIENT_STOCK",
                    INSUFFICIENT + " Hay " + UnitConversion.format(onHand) + " y se piden "
                            + UnitConversion.format(change.negate()) + ".");
        }
        if (onHand.add(change).compareTo(BigDecimal.valueOf(InventoryItem.MAX_ON_HAND)) > 0) {
            throw UnitConversion.outOfRange("La existencia no puede superar " + InventoryItem.MAX_ON_HAND + ".");
        }

        BigDecimal after = item.apply(change);
        InventoryMovement saved = movements.saveAndFlush(new InventoryMovement(item, type, change, after, reasonCode,
                reason, inputQuantity, inputLabel, userId, clock.instant()));
        return new MovementView(saved, userName(userId));
    }

    /** Cantidad de una entrada ya convertida a la unidad base, con lo que el usuario tecleó como instantánea. */
    private record EntryAmount(BigDecimal baseQuantity, BigDecimal inputQuantity, String inputLabel) {
    }

    /**
     * Convierte la cantidad de una entrada (en una unidad, en presentaciones o en la unidad base) a la unidad base.
     * Es la única conversión de entradas: la usan el movimiento manual y la recepción de una compra.
     */
    private EntryAmount entryAmount(InventoryItem item, BigDecimal quantity, InputUnit unit, Long presentationId) {
        if (presentationId != null) {
            InventoryItemPresentation presentation = presentations.findById(presentationId)
                    .filter(p -> p.getItemId().equals(item.getId()))
                    .orElseThrow(() -> BusinessException.notFound(PRESENTATION_NOT_FOUND));
            if (!presentation.isActive()) {
                throw BusinessException.coded(HttpStatus.CONFLICT, "PRESENTATION_INACTIVE", PRESENTATION_INACTIVE);
            }
            BigDecimal amount = conversion.presentationBase(quantity, presentation.getBaseQuantity(), MAX_MOVEMENT);
            BigDecimal typed = UnitConversion.normalized(quantity);
            return new EntryAmount(amount, typed, presentationLabel(item, presentation, typed));
        }
        BigDecimal amount = conversion.toBase(item.getUnitType(), quantity, unit, MAX_MOVEMENT, false);
        if (unit == null) {
            return new EntryAmount(amount, null, null);
        }
        return new EntryAmount(amount, UnitConversion.normalized(quantity), UnitConversion.label(unit, item.getUnit()));
    }

    /** Lo que una línea de compra aporta al inventario: cantidad base y la etiqueta de la unidad comprada. */
    public record PurchasePreview(BigDecimal baseQuantity, String unitLabel) {
    }

    /**
     * Comprueba, sin bloquear ni escribir, que la cantidad comprada se puede convertir a la unidad base del artículo
     * (unidad compatible, presentación del artículo y activa, rangos). Se usa al guardar el borrador; la recepción
     * vuelve a convertir bajo el bloqueo del artículo.
     */
    @Transactional(readOnly = true)
    public PurchasePreview previewPurchase(long itemId, BigDecimal quantity, InputUnit unit, Long presentationId) {
        InventoryItem item = items.findById(itemId).orElseThrow(() -> BusinessException.notFound(ITEM_NOT_FOUND));
        EntryAmount entry = entryAmount(item, quantity, unit, presentationId);
        return new PurchasePreview(entry.baseQuantity(),
                entry.inputLabel() != null ? entry.inputLabel() : item.getUnit());
    }

    /** Una línea de compra recibida: la entrada de inventario con su trazabilidad (compra, línea, proveedor, costo). */
    public record PurchaseEntry(long itemId, BigDecimal quantity, InputUnit unit, Long presentationId, long purchaseId,
            long purchaseLineId, long supplierId, long unitCost, long lineCost, String reason) {
    }

    /**
     * Registra la entrada de una línea de compra. Participa de la transacción de la recepción (nunca abre otra): el
     * artículo se bloquea aquí, y si algo falla se revierte la recepción completa. No admite artículos inactivos.
     *
     * @return la cantidad que entró, en la unidad base
     */
    @Transactional
    public BigDecimal receivePurchaseLine(PurchaseEntry e, long userId) {
        InventoryItem item = lock(e.itemId());
        if (!item.isActive()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ITEM_INACTIVE",
                    "El artículo \"" + item.getName() + "\" está inactivo: no se puede recibir una compra con él.");
        }
        EntryAmount entry = entryAmount(item, e.quantity(), e.unit(), e.presentationId());
        if (item.getQuantityOnHand().add(entry.baseQuantity())
                .compareTo(BigDecimal.valueOf(InventoryItem.MAX_ON_HAND)) > 0) {
            throw UnitConversion.outOfRange("La existencia de \"" + item.getName() + "\" no puede superar "
                    + InventoryItem.MAX_ON_HAND + ".");
        }
        BigDecimal after = item.apply(entry.baseQuantity());
        movements.saveAndFlush(InventoryMovement.forPurchase(item, entry.baseQuantity(), after, e.reason(),
                entry.inputQuantity(), entry.inputLabel(), e.purchaseId(), e.purchaseLineId(), e.supplierId(),
                e.unitCost(), e.lineCost(), userId, clock.instant()));
        return entry.baseQuantity();
    }

    /** Artículos activos bajo su mínimo (o agotados), primero los agotados. */
    @Transactional(readOnly = true)
    public List<InventoryItem> alerts() {
        return items.findAlerts();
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

    /** Campos que corresponden a cada tipo: {@code quantity} en entradas y salidas; el conteo, solo en ajustes. */
    private static void checkFields(MovementType type, MovementCommand c) {
        if (type == MovementType.ADJUSTMENT) {
            if (c.quantity() != null || c.presentationId() != null) {
                throw fieldNotAllowed(
                        "Un conteo físico usa \"counted\" y \"expectedBefore\", no \"quantity\" ni una presentación.");
            }
            if (c.counted() == null || c.expectedBefore() == null) {
                throw BusinessException.rule("El conteo físico necesita la cantidad contada y la existencia que veías.");
            }
            return;
        }
        if (c.counted() != null || c.expectedBefore() != null) {
            throw fieldNotAllowed("\"counted\" y \"expectedBefore\" solo existen en un ajuste (conteo físico).");
        }
        if (c.presentationId() != null && type != MovementType.ENTRY) {
            throw fieldNotAllowed("Las presentaciones de compra solo se usan en entradas.");
        }
        if (c.presentationId() != null && c.unit() != null) {
            throw UnitConversion.coded(UnitConversion.UNIT_INCOMPATIBLE,
                    "Con una presentación no se indica unidad: la cantidad es el número de presentaciones.");
        }
        if (c.quantity() == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "La cantidad es obligatoria.");
        }
    }

    private static BusinessException fieldNotAllowed(String message) {
        return BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "FIELD_NOT_ALLOWED", message);
    }

    /** Mínimo en unidad base (0 o más), o nulo si no se indicó. */
    private BigDecimal minStockBase(UnitType unitType, BigDecimal minStock, InputUnit minStockUnit) {
        if (minStock == null) {
            return null;
        }
        return conversion.toBase(unitType, minStock, minStockUnit, InventoryItem.MAX_ON_HAND, true);
    }

    /**
     * La unidad base ya significa algo si hay movimientos, presentaciones, recetas o productos vinculados (sus
     * unidades por venta están expresadas en esa unidad) que la usan.
     */
    private boolean unitTypeInUse(long itemId) {
        return movements.existsByItemId(itemId) || presentations.existsByItemId(itemId)
                || recipeLines.existsByInventoryItemId(itemId) || products.countByInventoryItemId(itemId) > 0;
    }

    private static String presentationLabel(InventoryItem item, InventoryItemPresentation presentation,
            BigDecimal packages) {
        return packages.toPlainString() + " x " + presentation.getName() + " ("
                + UnitConversion.describe(item.getUnitType(), item.getUnit(), presentation.getBaseQuantity()) + ")";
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
