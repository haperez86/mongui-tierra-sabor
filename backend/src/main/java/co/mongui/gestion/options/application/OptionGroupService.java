package co.mongui.gestion.options.application;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.options.domain.OptionChoice;
import co.mongui.gestion.options.domain.OptionGroup;
import co.mongui.gestion.options.infrastructure.OptionChoiceRepository;
import co.mongui.gestion.options.infrastructure.OptionGroupRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Admin write side of the option groups and their choices. Groups and choices are never deleted: they are
 * deactivated, so history and product assignments stay consistent.
 *
 * <p>Range rules (documented in {@code docs/27}): a single-choice group is always normalized to min/max 1/1; a multiple
 * group needs {@code 1 <= max} and {@code 0 <= min <= max} (a required one is raised to {@code min >= 1}); and, once the
 * group has active choices, {@code min} cannot exceed their number (it could never be satisfied). {@code max} above the
 * number of choices is harmless.
 */
@Service
public class OptionGroupService {

    public static final String NOT_FOUND = "El grupo de opciones no existe.";
    public static final String CHOICE_NOT_FOUND = "La opción no existe.";
    public static final String ITEM_NOT_FOUND = "El artículo de inventario no existe.";
    public static final BigDecimal MAX_UNITS = BigDecimal.valueOf(1_000_000L);

    /** Values of a group as sent by the admin. {@code minSelect}/{@code maxSelect} may be null (defaults apply). */
    public record GroupInput(String name, boolean required, boolean multiple, Integer minSelect, Integer maxSelect) {
    }

    /** Values of a choice as sent by the admin. {@code unitsPerSale} null means 1. */
    public record ChoiceInput(String name, long extraPrice, Long inventoryItemId, BigDecimal unitsPerSale) {
    }

    /** Normalized selection range. */
    record Range(int min, int max) {
    }

    private final OptionGroupRepository groups;
    private final OptionChoiceRepository choices;
    private final InventoryItemRepository items;
    private final Clock clock;

    public OptionGroupService(OptionGroupRepository groups, OptionChoiceRepository choices,
            InventoryItemRepository items, Clock clock) {
        this.groups = groups;
        this.choices = choices;
        this.items = items;
        this.clock = clock;
    }

    @Transactional
    public long create(GroupInput in) {
        String name = cleanName(in.name());
        if (groups.existsByNameIgnoreCase(name)) {
            throw duplicate("Ya existe un grupo de opciones con ese nombre.");
        }
        Range range = normalize(in.required(), in.multiple(), in.minSelect(), in.maxSelect());
        OptionGroup group = new OptionGroup(name, in.required(), in.multiple(), range.min(), range.max(),
                groups.maxSortOrder() + 1, clock.instant());
        return saveChecked(group).getId();
    }

    @Transactional
    public long update(long id, GroupInput in) {
        OptionGroup group = find(id);
        String name = cleanName(in.name());
        if (groups.existsByNameIgnoreCaseAndIdNot(name, id)) {
            throw duplicate("Ya existe un grupo de opciones con ese nombre.");
        }
        Range range = normalize(in.required(), in.multiple(), in.minSelect(), in.maxSelect());
        checkMinAgainstChoices(range, choices.countByGroupIdAndActiveTrue(id));
        group.edit(name, in.required(), in.multiple(), range.min(), range.max());
        return saveChecked(group).getId();
    }

    @Transactional
    public long setActive(long id, boolean active) {
        find(id).setActive(active);
        return id;
    }

    /** Orders the given groups by their position in {@code ids}; groups not listed keep their value. */
    @Transactional
    public void reorder(List<Long> ids) {
        List<Long> clean = distinct(ids);
        for (int i = 0; i < clean.size(); i++) {
            find(clean.get(i)).setSortOrder(i);
        }
    }

    @Transactional
    public long addChoice(long groupId, ChoiceInput in) {
        find(groupId);
        String name = cleanName(in.name());
        if (choices.existsByGroupIdAndNameIgnoreCase(groupId, name)) {
            throw duplicate("Ya existe una opción con ese nombre en este grupo.");
        }
        OptionChoice choice = new OptionChoice(groupId, name, checkPrice(in.extraPrice()),
                choices.maxSortOrder(groupId) + 1, checkItem(in.inventoryItemId()), checkUnits(in.unitsPerSale()));
        try {
            choices.saveAndFlush(choice);
        } catch (DataIntegrityViolationException e) {
            throw duplicate("Ya existe una opción con ese nombre en este grupo.");
        }
        return groupId;
    }

    /** @return the id of the group that owns the choice */
    @Transactional
    public long updateChoice(long choiceId, ChoiceInput in) {
        OptionChoice choice = findChoice(choiceId);
        String name = cleanName(in.name());
        if (choices.existsByGroupIdAndNameIgnoreCaseAndIdNot(choice.getGroupId(), name, choiceId)) {
            throw duplicate("Ya existe una opción con ese nombre en este grupo.");
        }
        choice.edit(name, checkPrice(in.extraPrice()), checkItem(in.inventoryItemId()), checkUnits(in.unitsPerSale()));
        try {
            choices.saveAndFlush(choice);
        } catch (DataIntegrityViolationException e) {
            throw duplicate("Ya existe una opción con ese nombre en este grupo.");
        }
        return choice.getGroupId();
    }

    /** One-tap "Agotado": only flips the manual flag; the linked-inventory rule is computed on read. */
    @Transactional
    public long setChoiceAvailable(long choiceId, boolean available) {
        OptionChoice choice = findChoice(choiceId);
        choice.setAvailable(available);
        return choice.getGroupId();
    }

    @Transactional
    public long setChoiceActive(long choiceId, boolean active) {
        OptionChoice choice = findChoice(choiceId);
        choice.setActive(active);
        return choice.getGroupId();
    }

    @Transactional
    public void reorderChoices(long groupId, List<Long> ids) {
        find(groupId);
        List<Long> clean = distinct(ids);
        for (int i = 0; i < clean.size(); i++) {
            OptionChoice choice = findChoice(clean.get(i));
            if (!choice.getGroupId().equals(groupId)) {
                throw BusinessException.rule("La opción no pertenece a este grupo.");
            }
            choice.setSortOrder(i);
        }
    }

    // ---- rules (package-visible for the unit tests)

    /** Same cap the admin screen applies: a group lets pick at most this many options. */
    static final int MAX_SELECT = 20;

    static Range normalize(boolean required, boolean multiple, Integer min, Integer max) {
        if (!multiple) {
            return new Range(1, 1);
        }
        int hi = max == null ? 1 : max;
        int lo = min == null ? (required ? 1 : 0) : min;
        if (required && lo < 1) {
            lo = 1;
        }
        if (hi > MAX_SELECT) {
            throw BusinessException.rule("El máximo no puede superar " + MAX_SELECT + " opciones.");
        }
        if (hi < 1 || lo < 0 || lo > hi) {
            throw BusinessException.rule("Revisa el mínimo y el máximo: el máximo es al menos 1 y el mínimo no puede superarlo.");
        }
        return new Range(lo, hi);
    }

    static void checkMinAgainstChoices(Range range, long activeChoices) {
        if (activeChoices > 0 && range.min() > activeChoices) {
            throw BusinessException.rule("El mínimo (" + range.min() + ") no puede superar las opciones activas del grupo ("
                    + activeChoices + ").");
        }
    }

    static String cleanName(String name) {
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty() || clean.length() > OptionGroup.MAX_NAME) {
            throw BusinessException.rule("El nombre es obligatorio (máximo " + OptionGroup.MAX_NAME + " caracteres).");
        }
        return clean;
    }

    static long checkPrice(long price) {
        if (price < 0 || price > OptionChoice.MAX_EXTRA_PRICE) {
            throw BusinessException.rule("El precio adicional debe ser un entero en COP de 0 a " + OptionChoice.MAX_EXTRA_PRICE + ".");
        }
        return price;
    }

    static BigDecimal checkUnits(BigDecimal units) {
        BigDecimal value = units == null ? BigDecimal.ONE : units;
        if (value.signum() <= 0 || value.compareTo(MAX_UNITS) > 0 || value.stripTrailingZeros().scale() > 3) {
            throw BusinessException.rule("Las unidades por venta deben ser mayores que 0 y tener máximo 3 decimales.");
        }
        return value.setScale(3);
    }

    private Long checkItem(Long inventoryItemId) {
        if (inventoryItemId != null && !items.existsById(inventoryItemId)) {
            throw BusinessException.rule(ITEM_NOT_FOUND);
        }
        return inventoryItemId;
    }

    private OptionGroup find(long id) {
        return groups.findById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    private OptionChoice findChoice(long id) {
        return choices.findById(id).orElseThrow(() -> BusinessException.notFound(CHOICE_NOT_FOUND));
    }

    private OptionGroup saveChecked(OptionGroup group) {
        try {
            return groups.saveAndFlush(group);
        } catch (DataIntegrityViolationException e) {
            throw duplicate("Ya existe un grupo de opciones con ese nombre.");
        }
    }

    private static List<Long> distinct(List<Long> ids) {
        if (ids == null) {
            throw BusinessException.rule("Indica el orden de los elementos.");
        }
        Set<Long> seen = new HashSet<>();
        for (Long id : ids) {
            if (id == null || !seen.add(id)) {
                throw BusinessException.rule("El orden tiene elementos repetidos o vacíos.");
            }
        }
        return ids;
    }

    private static BusinessException duplicate(String message) {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE", message);
    }
}
