package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.InventoryItemPresentation;
import co.mongui.gestion.inventory.infrastructure.InventoryItemPresentationRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Presentaciones habituales de compra de un artículo ("bulto de papa" = 50 kg). Solo guardan cuántas unidades base
 * trae una presentación; la existencia sigue siempre en la unidad base. Se desactivan, no se borran.
 */
@Service
public class PresentationService {

    public static final int MAX_NAME = 40;
    public static final String NOT_FOUND = "La presentación no existe.";
    public static final String DUPLICATE = "Ya existe una presentación con ese nombre en este artículo.";

    /** Presentación con su artículo, para formar la etiqueta de la cantidad que trae. */
    public record PresentationView(InventoryItemPresentation presentation, InventoryItem item) {
    }

    private final InventoryItemRepository items;
    private final InventoryItemPresentationRepository presentations;
    private final UnitConversion conversion;
    private final Clock clock;

    public PresentationService(InventoryItemRepository items, InventoryItemPresentationRepository presentations,
            UnitConversion conversion, Clock clock) {
        this.items = items;
        this.presentations = presentations;
        this.conversion = conversion;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<PresentationView> list(long itemId) {
        InventoryItem item = items.findById(itemId)
                .orElseThrow(() -> BusinessException.notFound(InventoryService.ITEM_NOT_FOUND));
        return presentations.findByItem(itemId).stream().map(p -> new PresentationView(p, item)).toList();
    }

    @Transactional
    public PresentationView create(long itemId, String name, BigDecimal quantity, InputUnit unit) {
        String clean = checkName(name);
        UnitConversion.checkFormat(quantity);
        InventoryItem item = lock(itemId);
        BigDecimal base = base(item, quantity, unit);
        if (presentations.existsByItemIdAndNameIgnoreCase(itemId, clean)) {
            throw duplicate();
        }
        InventoryItemPresentation saved = save(new InventoryItemPresentation(itemId, clean, base, clock.instant()));
        return new PresentationView(saved, item);
    }

    @Transactional
    public PresentationView update(long itemId, long id, String name, BigDecimal quantity, InputUnit unit) {
        String clean = checkName(name);
        UnitConversion.checkFormat(quantity);
        InventoryItem item = lock(itemId);
        InventoryItemPresentation presentation = find(itemId, id);
        BigDecimal base = base(item, quantity, unit);
        if (presentations.existsByItemIdAndNameIgnoreCaseAndIdNot(itemId, clean, id)) {
            throw duplicate();
        }
        presentation.edit(clean, base);
        return new PresentationView(save(presentation), item);
    }

    @Transactional
    public PresentationView setActive(long itemId, long id, Boolean active) {
        if (active == null) {
            throw BusinessException.rule("Indica si la presentación está activa.");
        }
        InventoryItem item = lock(itemId);
        InventoryItemPresentation presentation = find(itemId, id);
        presentation.setActive(active);
        return new PresentationView(save(presentation), item);
    }

    private BigDecimal base(InventoryItem item, BigDecimal quantity, InputUnit unit) {
        if (quantity == null) {
            throw BusinessException.rule("La cantidad que trae la presentación es obligatoria.");
        }
        return conversion.toBase(item.getUnitType(), quantity, unit, InventoryItemPresentation.MAX_BASE_QUANTITY,
                false);
    }

    private InventoryItem lock(long itemId) {
        return items.lockById(itemId).orElseThrow(() -> BusinessException.notFound(InventoryService.ITEM_NOT_FOUND));
    }

    private InventoryItemPresentation find(long itemId, long id) {
        return presentations.findById(id).filter(p -> p.getItemId().equals(itemId))
                .orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    private InventoryItemPresentation save(InventoryItemPresentation presentation) {
        try {
            return presentations.saveAndFlush(presentation);
        } catch (DataIntegrityViolationException e) {
            throw duplicate();
        }
    }

    private static String checkName(String name) {
        String clean = name == null ? "" : name.strip();
        if (clean.isEmpty()) {
            throw BusinessException.rule("El nombre de la presentación es obligatorio.");
        }
        if (clean.length() > MAX_NAME) {
            throw BusinessException.rule("El nombre admite máximo " + MAX_NAME + " caracteres.");
        }
        return clean;
    }

    private static BusinessException duplicate() {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE_PRESENTATION", DUPLICATE);
    }
}
