package co.mongui.gestion.purchasing.application;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.purchasing.domain.Purchase;
import co.mongui.gestion.purchasing.domain.PurchaseLine;
import co.mongui.gestion.purchasing.domain.PurchaseStatus;
import co.mongui.gestion.purchasing.domain.Supplier;
import co.mongui.gestion.purchasing.infrastructure.PurchaseLineRepository;
import co.mongui.gestion.purchasing.infrastructure.PurchaseRepository;
import co.mongui.gestion.purchasing.infrastructure.SupplierRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;

/**
 * Compras a proveedores: borrador, recepción y cancelación.
 *
 * <p><b>Borrador:</b> se crea, se edita y se cancela sin tocar el inventario. <b>Recepción:</b> bloquea la compra
 * ({@code FOR UPDATE}), y en <i>esa misma transacción</i> registra la entrada de cada línea con
 * {@link InventoryService#receivePurchaseLine} (el artículo se bloquea ahí, en orden de id) y cierra la compra. Si
 * cualquier línea falla se revierte todo: no hay recepciones parciales. Un reintento ve la compra ya recibida y
 * responde 409 sin registrar nada; el índice único de {@code inventory_movement.purchase_line_id} es la segunda
 * barrera. Una compra recibida no se edita ni se cancela; si hay un error, el inventario se corrige con un ajuste.
 *
 * <p>Los costos son costos de adquisición: no tocan el precio de venta del menú.
 */
@Service
public class PurchaseService {

    public static final int MAX_LINES = 100;
    public static final int MAX_DOCUMENT = 40;
    public static final int MAX_NOTES = 300;
    public static final long MAX_UNIT_COST = 100_000_000L;
    public static final long MAX_SUBTOTAL = 100_000_000_000L;
    public static final long MAX_TOTAL = 1_000_000_000_000L;
    public static final String NOT_FOUND = "La compra no existe.";

    /** Una línea pedida: artículo, cantidad en la unidad o la presentación, y costo por esa unidad o presentación. */
    public record LineCommand(Long inventoryItemId, BigDecimal quantity, InputUnit unit, Long presentationId,
            Long unitCost) {
    }

    public record Command(Long supplierId, LocalDate date, String documentNumber, String notes,
            List<LineCommand> lines) {
    }

    public record LineView(PurchaseLine line, String itemName) {
    }

    public record Summary(Purchase purchase, String supplierName, int lineCount) {
    }

    public record Detail(Purchase purchase, String supplierName, List<LineView> lines, String createdByName,
            String receivedByName, String cancelledByName) {
    }

    /** Filtros del listado; todos opcionales. */
    public record Filter(String q, PurchaseStatus status, Long supplierId, LocalDate from, LocalDate to) {
    }

    private record Prepared(Supplier supplier, LocalDate date, String documentNumber, String notes,
            List<PurchaseLine> lines, long total) {
    }

    private final PurchaseRepository purchases;
    private final PurchaseLineRepository lines;
    private final SupplierRepository suppliers;
    private final InventoryItemRepository items;
    private final InventoryService inventory;
    private final AppUserRepository users;
    private final Clock clock;
    private final ZoneId zone;

    public PurchaseService(PurchaseRepository purchases, PurchaseLineRepository lines, SupplierRepository suppliers,
            InventoryItemRepository items, InventoryService inventory, AppUserRepository users, Clock clock,
            ZoneId businessZone) {
        this.purchases = purchases;
        this.lines = lines;
        this.suppliers = suppliers;
        this.items = items;
        this.inventory = inventory;
        this.users = users;
        this.clock = clock;
        this.zone = businessZone;
    }

    /** Página de compras, la más reciente primero. Proveedores y número de líneas se resuelven por lotes. */
    @Transactional(readOnly = true)
    public Page<Summary> list(Filter filter, int page, int size) {
        if (filter.from() != null && filter.to() != null && filter.to().isBefore(filter.from())) {
            throw BusinessException.rule("La fecha final no puede ser anterior a la inicial.");
        }
        String text = Searching.query(filter.q());
        Specification<Purchase> spec = (root, query, cb) -> {
            List<Predicate> all = new ArrayList<>();
            if (filter.status() != null) {
                all.add(cb.equal(root.get("status"), filter.status()));
            }
            if (filter.supplierId() != null) {
                all.add(cb.equal(root.get("supplierId"), filter.supplierId()));
            }
            if (filter.from() != null) {
                all.add(cb.greaterThanOrEqualTo(root.<LocalDate>get("purchaseDate"), filter.from()));
            }
            if (filter.to() != null) {
                all.add(cb.lessThanOrEqualTo(root.<LocalDate>get("purchaseDate"), filter.to()));
            }
            if (text != null) {
                Subquery<Long> bySupplier = query.subquery(Long.class);
                Root<Supplier> s = bySupplier.from(Supplier.class);
                bySupplier.select(s.get("id")).where(Searching.contains(cb, s.get("name"), text));
                all.add(cb.or(Searching.contains(cb, root.get("documentNumber"), text),
                        root.get("supplierId").in(bySupplier)));
            }
            return cb.and(all.toArray(Predicate[]::new));
        };
        Page<Purchase> found = purchases.findAll(spec,
                Searching.page(page, size, Sort.by(Sort.Order.desc("purchaseDate"), Sort.Order.desc("id"))));
        List<Long> ids = found.getContent().stream().map(Purchase::getId).toList();
        Map<Long, Integer> counts = new HashMap<>();
        if (!ids.isEmpty()) {
            for (Object[] row : lines.countByPurchaseIds(ids)) {
                counts.put((Long) row[0], ((Long) row[1]).intValue());
            }
        }
        Map<Long, String> supplierNames = supplierNames(
                found.getContent().stream().map(Purchase::getSupplierId).collect(Collectors.toSet()));
        return found.map(p -> new Summary(p, supplierNames.getOrDefault(p.getSupplierId(), "—"),
                counts.getOrDefault(p.getId(), 0)));
    }

    @Transactional(readOnly = true)
    public Detail get(long id) {
        return detail(purchases.findById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND)));
    }

    /** Crea un borrador. No modifica el inventario. */
    @Transactional
    public Detail create(Command command, long userId) {
        Prepared prepared = prepare(command, null);
        Purchase purchase = new Purchase(prepared.supplier().getId(), prepared.date(), prepared.documentNumber(),
                prepared.notes(), prepared.total(), userId, clock.instant());
        try {
            purchases.saveAndFlush(purchase);
        } catch (DataIntegrityViolationException e) {
            throw duplicateDocument();
        }
        saveLines(purchase.getId(), prepared.lines());
        return detail(purchase);
    }

    /** Reemplaza el encabezado y todas las líneas de un borrador. Una compra recibida o cancelada no se modifica. */
    @Transactional
    public Detail update(long id, Command command, long userId) {
        Purchase purchase = lock(id);
        if (!purchase.isDraft()) {
            throw notDraft(purchase);
        }
        Prepared prepared = prepare(command, id);
        purchase.edit(prepared.supplier().getId(), prepared.date(), prepared.documentNumber(), prepared.notes(),
                prepared.total(), clock.instant());
        try {
            purchases.saveAndFlush(purchase);
        } catch (DataIntegrityViolationException e) {
            throw duplicateDocument();
        }
        lines.deleteByPurchaseId(id);
        saveLines(id, prepared.lines());
        return detail(purchase);
    }

    /**
     * Recibe la compra completa: una entrada de inventario por línea, todas en esta transacción. Dos llamadas
     * (reintento, doble clic, dos administradores) no duplican nada: la segunda responde 409.
     */
    @Transactional
    public Detail receive(long id, long userId) {
        Purchase purchase = lock(id);
        if (purchase.getStatus() == PurchaseStatus.RECEIVED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ALREADY_RECEIVED",
                    "La compra ya fue recibida: no se registró ningún movimiento nuevo.");
        }
        if (purchase.getStatus() == PurchaseStatus.CANCELLED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "PURCHASE_CANCELLED",
                    "La compra está cancelada: no se puede recibir.");
        }
        Supplier supplier = suppliers.findById(purchase.getSupplierId())
                .orElseThrow(() -> BusinessException.notFound(SupplierService.NOT_FOUND));
        if (!supplier.isActive()) {
            throw supplierInactive();
        }
        List<PurchaseLine> toReceive = lines.findByPurchaseIdOrderByInventoryItemId(id);
        if (toReceive.isEmpty()) {
            throw BusinessException.rule("La compra no tiene líneas.");
        }
        String reason = "Compra #" + id + (purchase.getDocumentNumber() == null ? "" : " · " + purchase.getDocumentNumber());
        for (PurchaseLine line : toReceive) {
            BigDecimal base = inventory.receivePurchaseLine(new InventoryService.PurchaseEntry(line.getInventoryItemId(),
                    line.getQuantity(), line.getInputUnit(), line.getPresentationId(), id, line.getId(),
                    supplier.getId(), line.getUnitCost(), line.getSubtotal(), reason), userId);
            line.received(base);
        }
        purchase.markReceived(userId, clock.instant());
        purchases.saveAndFlush(purchase);
        return detail(purchase);
    }

    /** Cancela un borrador (no mueve inventario). Una compra recibida no se cancela. */
    @Transactional
    public Detail cancel(long id, long userId) {
        Purchase purchase = lock(id);
        if (purchase.getStatus() == PurchaseStatus.CANCELLED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "ALREADY_CANCELLED", "La compra ya está cancelada.");
        }
        if (purchase.getStatus() == PurchaseStatus.RECEIVED) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "PURCHASE_RECEIVED",
                    "Una compra recibida no se cancela: corrige el inventario con un ajuste.");
        }
        purchase.cancel(userId, clock.instant());
        purchases.saveAndFlush(purchase);
        return detail(purchase);
    }

    // ---- validación y cálculo ----

    private Prepared prepare(Command c, Long purchaseId) {
        if (c.supplierId() == null) {
            throw BusinessException.rule("Selecciona el proveedor.");
        }
        Supplier supplier = suppliers.findById(c.supplierId())
                .orElseThrow(() -> BusinessException.notFound(SupplierService.NOT_FOUND));
        if (!supplier.isActive()) {
            throw supplierInactive();
        }
        if (c.date() == null) {
            throw BusinessException.rule("La fecha de la compra es obligatoria.");
        }
        if (c.date().isAfter(LocalDate.now(clock.withZone(zone)))) {
            throw BusinessException.rule("La fecha de la compra no puede ser futura.");
        }
        String document = text(c.documentNumber(), MAX_DOCUMENT, "El documento");
        String notes = text(c.notes(), MAX_NOTES, "Las observaciones");
        if (document != null && purchases.existsBySupplierIdAndDocumentNumberIgnoreCaseAndStatusNotAndIdNot(
                supplier.getId(), document, PurchaseStatus.CANCELLED, purchaseId == null ? 0L : purchaseId)) {
            throw duplicateDocument();
        }
        List<LineCommand> requested = c.lines() == null ? List.of() : c.lines();
        if (requested.isEmpty() || requested.size() > MAX_LINES) {
            throw BusinessException.rule("La compra necesita entre 1 y " + MAX_LINES + " líneas.");
        }
        Set<Long> itemIds = new HashSet<>();
        for (LineCommand l : requested) {
            if (l == null || l.inventoryItemId() == null) {
                throw BusinessException.rule("Cada línea necesita un artículo.");
            }
            if (!itemIds.add(l.inventoryItemId())) {
                throw BusinessException.rule("Cada artículo puede aparecer una sola vez en la compra.");
            }
        }
        Map<Long, InventoryItem> found = items.findAllById(itemIds).stream()
                .collect(Collectors.toMap(InventoryItem::getId, i -> i));
        List<PurchaseLine> built = new ArrayList<>();
        long total = 0;
        int number = 1;
        for (LineCommand l : requested) {
            InventoryItem item = found.get(l.inventoryItemId());
            if (item == null) {
                throw BusinessException.notFound(InventoryService.ITEM_NOT_FOUND);
            }
            if (!item.isActive()) {
                throw BusinessException.coded(HttpStatus.CONFLICT, "ITEM_INACTIVE",
                        "El artículo \"" + item.getName() + "\" está inactivo: no se puede comprar.");
            }
            if (l.quantity() == null || l.quantity().signum() <= 0) {
                throw BusinessException.rule("La cantidad de \"" + item.getName() + "\" debe ser mayor que 0.");
            }
            if (l.unitCost() == null || l.unitCost() < 1 || l.unitCost() > MAX_UNIT_COST) {
                throw BusinessException.rule("El costo unitario de \"" + item.getName() + "\" debe estar entre 1 y "
                        + MAX_UNIT_COST + " pesos.");
            }
            UnitConversion.checkFormat(l.quantity());
            InventoryService.PurchasePreview preview = inventory.previewPurchase(item.getId(), l.quantity(), l.unit(),
                    l.presentationId());
            BigDecimal subtotal = l.quantity().multiply(BigDecimal.valueOf(l.unitCost())).setScale(0,
                    RoundingMode.HALF_UP);
            if (subtotal.compareTo(BigDecimal.valueOf(MAX_SUBTOTAL)) > 0) {
                throw BusinessException.rule("El subtotal de \"" + item.getName() + "\" es demasiado grande.");
            }
            total = Math.addExact(total, subtotal.longValueExact());
            if (total > MAX_TOTAL) {
                throw BusinessException.rule("El total de la compra es demasiado grande.");
            }
            built.add(new PurchaseLine(0, number++, item.getId(), l.presentationId(),
                    UnitConversion.normalized(l.quantity()), l.presentationId() == null ? l.unit() : null,
                    preview.unitLabel(), l.unitCost(), subtotal.longValueExact()));
        }
        return new Prepared(supplier, c.date(), document, notes, built, total);
    }

    private void saveLines(long purchaseId, List<PurchaseLine> prepared) {
        List<PurchaseLine> toSave = prepared.stream()
                .map(l -> new PurchaseLine(purchaseId, l.getLineNumber(), l.getInventoryItemId(),
                        l.getPresentationId(), l.getQuantity(), l.getInputUnit(), l.getUnitLabel(), l.getUnitCost(),
                        l.getSubtotal()))
                .toList();
        lines.saveAllAndFlush(toSave);
    }

    // ---- lectura por lotes ----

    private Detail detail(Purchase purchase) {
        List<PurchaseLine> own = lines.findByPurchaseIdOrderByLineNumber(purchase.getId());
        Map<Long, String> itemNames = items
                .findAllById(own.stream().map(PurchaseLine::getInventoryItemId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(InventoryItem::getId, InventoryItem::getName));
        Set<Long> userIds = new HashSet<>();
        userIds.add(purchase.getCreatedBy());
        if (purchase.getReceivedBy() != null) {
            userIds.add(purchase.getReceivedBy());
        }
        if (purchase.getCancelledBy() != null) {
            userIds.add(purchase.getCancelledBy());
        }
        Map<Long, String> userNames = users.findAllById(userIds).stream()
                .collect(Collectors.toMap(AppUser::getId, AppUser::getFullName));
        return new Detail(purchase, supplierNames(Set.of(purchase.getSupplierId())).getOrDefault(purchase.getSupplierId(), "—"),
                own.stream().map(l -> new LineView(l, itemNames.getOrDefault(l.getInventoryItemId(), "—"))).toList(),
                userNames.getOrDefault(purchase.getCreatedBy(), "—"),
                purchase.getReceivedBy() == null ? null : userNames.getOrDefault(purchase.getReceivedBy(), "—"),
                purchase.getCancelledBy() == null ? null : userNames.getOrDefault(purchase.getCancelledBy(), "—"));
    }

    private Map<Long, String> supplierNames(Set<Long> ids) {
        return suppliers.findAllById(ids).stream().collect(Collectors.toMap(Supplier::getId, Supplier::getName));
    }

    private Purchase lock(long id) {
        return purchases.lockById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    private static String text(String value, int max, String label) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.length() > max) {
            throw BusinessException.rule(label + " admite máximo " + max + " caracteres.");
        }
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static BusinessException notDraft(Purchase purchase) {
        return BusinessException.coded(HttpStatus.CONFLICT, "PURCHASE_NOT_DRAFT",
                purchase.getStatus() == PurchaseStatus.RECEIVED
                        ? "La compra ya fue recibida: no se puede modificar."
                        : "La compra está cancelada: no se puede modificar.");
    }

    private static BusinessException supplierInactive() {
        return BusinessException.coded(HttpStatus.CONFLICT, "SUPPLIER_INACTIVE",
                "El proveedor está inactivo: actívalo para registrar o recibir compras.");
    }

    private static BusinessException duplicateDocument() {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE_DOCUMENT",
                "Ya hay una compra de este proveedor con ese documento.");
    }
}
