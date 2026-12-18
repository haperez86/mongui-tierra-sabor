package co.mongui.gestion.options.application;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.options.domain.CommandItemOption;
import co.mongui.gestion.options.domain.OptionChoice;
import co.mongui.gestion.options.domain.OptionGroup;
import co.mongui.gestion.options.domain.ProductOptionGroup;
import co.mongui.gestion.options.infrastructure.CommandItemOptionRepository;
import co.mongui.gestion.options.infrastructure.OptionChoiceRepository;
import co.mongui.gestion.options.infrastructure.OptionGroupRepository;
import co.mongui.gestion.options.infrastructure.ProductOptionGroupRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Validates the options chosen on the lines of a command and freezes them. Error codes ({@code ProblemDetail.code}):
 * {@code OPTION_REQUIRED} (422, a required group has too few picks), {@code OPTION_INVALID} (422, unknown, duplicated,
 * inactive or foreign choice, or a count outside min/max) and {@code OPTION_SOLD_OUT} (409, the choice is "Agotado" or
 * its linked article cannot cover a sale).
 */
@Service
public class OptionSelectionService {

    public static final String OPTION_REQUIRED = "OPTION_REQUIRED";
    public static final String OPTION_INVALID = "OPTION_INVALID";
    public static final String OPTION_SOLD_OUT = "OPTION_SOLD_OUT";

    /** Options requested for one line. */
    public record Request(long productId, List<Long> optionIds) {
    }

    /** A validated choice with everything that is frozen or deducted. */
    public record Chosen(long optionId, long groupId, String groupName, String name, long extraPrice,
            Long inventoryItemId, BigDecimal unitsPerSale) {
    }

    private final ProductOptionGroupRepository links;
    private final OptionGroupRepository groups;
    private final OptionChoiceRepository choices;
    private final InventoryItemRepository items;
    private final CommandItemOptionRepository snapshots;

    public OptionSelectionService(ProductOptionGroupRepository links, OptionGroupRepository groups,
            OptionChoiceRepository choices, InventoryItemRepository items, CommandItemOptionRepository snapshots) {
        this.links = links;
        this.groups = groups;
        this.choices = choices;
        this.items = items;
        this.snapshots = snapshots;
    }

    /** Validates every line (all or nothing) and returns, per line and in order, the chosen options. */
    @Transactional(readOnly = true)
    public List<List<Chosen>> resolve(List<Request> requests) {
        List<Long> productIds = requests.stream().map(Request::productId).distinct().toList();
        Map<Long, List<ProductOptionGroup>> linkByProduct = links
                .findByProductIdInOrderByProductIdAscSortOrderAscGroupIdAsc(productIds).stream()
                .collect(Collectors.groupingBy(ProductOptionGroup::getProductId));
        List<Long> groupIds = linkByProduct.values().stream().flatMap(Collection::stream)
                .map(ProductOptionGroup::getGroupId).distinct().toList();
        Map<Long, OptionGroup> groupById = groups.findAllById(groupIds).stream()
                .collect(Collectors.toMap(OptionGroup::getId, Function.identity()));
        Map<Long, List<OptionChoice>> choicesByGroup = groupIds.isEmpty() ? Map.of()
                : choices.findByGroupIdInOrderBySortOrderAscIdAsc(groupIds).stream()
                        .collect(Collectors.groupingBy(OptionChoice::getGroupId));
        Map<Long, InventoryItem> stock = items.findAllById(choicesByGroup.values().stream().flatMap(Collection::stream)
                .map(OptionChoice::getInventoryItemId).filter(java.util.Objects::nonNull).distinct().toList()).stream()
                .collect(Collectors.toMap(InventoryItem::getId, Function.identity()));

        List<List<Chosen>> result = new ArrayList<>();
        for (Request request : requests) {
            List<OptionGroup> assigned = new ArrayList<>();
            for (ProductOptionGroup link : linkByProduct.getOrDefault(request.productId(), List.of())) {
                OptionGroup g = groupById.get(link.getGroupId());
                if (g != null && g.isActive()) {
                    assigned.add(g);
                }
            }
            result.add(resolveLine(request, assigned, choicesByGroup, stock));
        }
        return result;
    }

    private static List<Chosen> resolveLine(Request request, List<OptionGroup> assigned,
            Map<Long, List<OptionChoice>> choicesByGroup, Map<Long, InventoryItem> stock) {
        List<Long> ids = request.optionIds() == null ? List.of() : request.optionIds();
        Set<Long> seen = new HashSet<>();
        Map<Long, OptionChoice> offered = new HashMap<>();
        Map<Long, OptionGroup> ownerOf = new HashMap<>();
        for (OptionGroup g : assigned) {
            for (OptionChoice c : choicesByGroup.getOrDefault(g.getId(), List.of())) {
                offered.put(c.getId(), c);
                ownerOf.put(c.getId(), g);
            }
        }
        Map<Long, List<OptionChoice>> picked = new HashMap<>();
        for (Long id : ids) {
            OptionChoice choice = id == null ? null : offered.get(id);
            if (choice == null || !choice.isActive() || !seen.add(id)) {
                throw invalid("La opción seleccionada no es válida para este producto.", null);
            }
            OptionGroup group = ownerOf.get(id);
            if (OptionStock.soldOut(choice, choice.getInventoryItemId() == null ? null : stock.get(choice.getInventoryItemId()))) {
                throw new BusinessException(HttpStatus.CONFLICT, "«" + choice.getName() + "» está agotado.",
                        Map.of("code", OPTION_SOLD_OUT, "optionId", choice.getId(), "optionName", choice.getName(),
                                "groupId", group.getId()));
            }
            picked.computeIfAbsent(group.getId(), k -> new ArrayList<>()).add(choice);
        }
        List<Chosen> chosen = new ArrayList<>();
        for (OptionGroup group : assigned) {
            boolean offersChoices = choicesByGroup.getOrDefault(group.getId(), List.of()).stream()
                    .anyMatch(OptionChoice::isActive);
            List<OptionChoice> mine = picked.getOrDefault(group.getId(), List.of());
            checkGroup(group, mine.size(), offersChoices);
            for (OptionChoice c : mine) {
                chosen.add(new Chosen(c.getId(), group.getId(), group.getName(), c.getName(), c.getExtraPrice(),
                        c.getInventoryItemId(), c.getUnitsPerSale()));
            }
        }
        return chosen;
    }

    /**
     * Count rules of one group. A group with no active choice cannot be satisfied and is skipped. Nothing picked is
     * fine for an optional group and {@code OPTION_REQUIRED} for a required one; otherwise the count must be within
     * min..max ({@code OPTION_INVALID}, except a required group below its minimum, which is {@code OPTION_REQUIRED}).
     */
    static void checkGroup(OptionGroup group, int count, boolean offersChoices) {
        if (!offersChoices) {
            return;
        }
        if (count == 0) {
            if (group.isRequired()) {
                throw new BusinessException(HttpStatus.UNPROCESSABLE_CONTENT, "Elige una opción de «" + group.getName() + "».",
                        Map.of("code", OPTION_REQUIRED, "groupId", group.getId(), "groupName", group.getName()));
            }
            return;
        }
        if (count < group.getMinSelect() && group.isRequired()) {
            throw new BusinessException(HttpStatus.UNPROCESSABLE_CONTENT,
                    "Elige al menos " + group.getMinSelect() + " opciones de «" + group.getName() + "».",
                    Map.of("code", OPTION_REQUIRED, "groupId", group.getId(), "groupName", group.getName()));
        }
        if (count < group.getMinSelect() || count > group.getMaxSelect()) {
            throw invalid(group.getMaxSelect() == 1 ? "Elige solo una opción de «" + group.getName() + "»."
                    : "Elige entre " + group.getMinSelect() + " y " + group.getMaxSelect() + " opciones de «"
                            + group.getName() + "».", group);
        }
    }

    /** Frozen price: the surcharges of all chosen options added up (COP). */
    public static long surcharge(List<Chosen> chosen) {
        return chosen.stream().mapToLong(Chosen::extraPrice).sum();
    }

    /** Writes the snapshot of the chosen options of a saved line. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(long commandItemId, List<Chosen> chosen) {
        if (chosen.isEmpty()) {
            return;
        }
        snapshots.saveAll(chosen.stream().map(c -> new CommandItemOption(commandItemId, c.optionId(), c.groupName(),
                c.name(), c.extraPrice())).toList());
    }

    private static BusinessException invalid(String message, OptionGroup group) {
        Map<String, Object> props = group == null ? Map.of("code", OPTION_INVALID)
                : Map.of("code", OPTION_INVALID, "groupId", group.getId(), "groupName", group.getName());
        return new BusinessException(HttpStatus.UNPROCESSABLE_CONTENT, message, props);
    }
}
