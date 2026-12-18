package co.mongui.gestion.options.application;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.options.application.OptionViews.ChoiceView;
import co.mongui.gestion.options.application.OptionViews.GroupView;
import co.mongui.gestion.options.domain.OptionChoice;
import co.mongui.gestion.options.domain.OptionGroup;
import co.mongui.gestion.options.domain.ProductOptionGroup;
import co.mongui.gestion.options.infrastructure.OptionChoiceRepository;
import co.mongui.gestion.options.infrastructure.OptionGroupRepository;
import co.mongui.gestion.options.infrastructure.ProductOptionGroupRepository;

/** Read side of the options: what each product offers and the admin list, with the effective sold-out state. */
@Service
public class OptionCatalog {

    private final OptionGroupRepository groups;
    private final OptionChoiceRepository choices;
    private final ProductOptionGroupRepository links;
    private final InventoryItemRepository items;

    public OptionCatalog(OptionGroupRepository groups, OptionChoiceRepository choices,
            ProductOptionGroupRepository links, InventoryItemRepository items) {
        this.groups = groups;
        this.choices = choices;
        this.links = links;
        this.items = items;
    }

    /**
     * Active groups (with their active choices) assigned to each product, in the assigned order. Products without
     * groups are present with an empty list.
     */
    @Transactional(readOnly = true)
    public Map<Long, List<GroupView>> groupsByProduct(Collection<Long> productIds) {
        Map<Long, List<GroupView>> result = new LinkedHashMap<>();
        productIds.forEach(id -> result.put(id, new ArrayList<>()));
        if (productIds.isEmpty()) {
            return result;
        }
        List<ProductOptionGroup> assigned = links.findByProductIdInOrderByProductIdAscSortOrderAscGroupIdAsc(productIds);
        if (assigned.isEmpty()) {
            return result;
        }
        Map<Long, GroupView> byGroup = views(assigned.stream().map(ProductOptionGroup::getGroupId).distinct().toList(),
                false, null).stream().collect(Collectors.toMap(GroupView::id, Function.identity()));
        for (ProductOptionGroup link : assigned) {
            GroupView view = byGroup.get(link.getGroupId());
            if (view != null) {
                result.get(link.getProductId()).add(view);
            }
        }
        return result;
    }

    /** Products that cannot be ordered because a required group offers only sold-out choices. */
    @Transactional(readOnly = true)
    public Set<Long> productsBlockedBySoldOut(Collection<Long> productIds) {
        Set<Long> blocked = new HashSet<>();
        groupsByProduct(productIds).forEach((productId, list) -> {
            if (list.stream().anyMatch(g -> g.required() && !g.choices().isEmpty()
                    && g.choices().stream().allMatch(ChoiceView::soldOut))) {
                blocked.add(productId);
            }
        });
        return blocked;
    }

    /** Admin list. Without {@code includeInactive}: active groups with active choices only. */
    @Transactional(readOnly = true)
    public List<GroupView> adminList(boolean includeInactive) {
        List<Long> ids = (includeInactive ? groups.findAllByOrderBySortOrderAscIdAsc()
                : groups.findByActiveTrueOrderBySortOrderAscIdAsc()).stream().map(OptionGroup::getId).toList();
        return views(ids, includeInactive, countProducts());
    }

    @Transactional(readOnly = true)
    public GroupView adminGroup(long id) {
        return views(List.of(id), true, countProducts()).getFirst();
    }

    private Map<Long, Long> countProducts() {
        Map<Long, Long> counts = new HashMap<>();
        links.countProductsByGroup().forEach(row -> counts.put((Long) row[0], ((Number) row[1]).longValue()));
        return counts;
    }

    /**
     * Builds the views of the given groups, keeping the order of {@code groupIds} only for the admin lists (the
     * caller re-orders by product link otherwise). Inactive groups are skipped unless {@code includeInactive}.
     */
    private List<GroupView> views(List<Long> groupIds, boolean includeInactive, Map<Long, Long> productCounts) {
        if (groupIds.isEmpty()) {
            return List.of();
        }
        Map<Long, OptionGroup> byId = groups.findAllById(groupIds).stream()
                .collect(Collectors.toMap(OptionGroup::getId, Function.identity()));
        List<OptionChoice> all = choices.findByGroupIdInOrderBySortOrderAscIdAsc(groupIds);
        Map<Long, InventoryItem> stock = items.findAllById(all.stream().map(OptionChoice::getInventoryItemId)
                .filter(java.util.Objects::nonNull).distinct().toList()).stream()
                .collect(Collectors.toMap(InventoryItem::getId, Function.identity()));
        Map<Long, List<ChoiceView>> choicesByGroup = new HashMap<>();
        for (OptionChoice c : all) {
            if (!includeInactive && !c.isActive()) {
                continue;
            }
            choicesByGroup.computeIfAbsent(c.getGroupId(), k -> new ArrayList<>())
                    .add(new ChoiceView(c.getId(), c.getName(), c.getExtraPrice(), c.getSortOrder(), c.isAvailable(),
                            OptionStock.soldOut(c, c.getInventoryItemId() == null ? null : stock.get(c.getInventoryItemId())),
                            c.getInventoryItemId(), c.getUnitsPerSale(), c.isActive()));
        }
        List<GroupView> result = new ArrayList<>();
        for (Long id : groupIds) {
            OptionGroup g = byId.get(id);
            if (g == null || (!includeInactive && !g.isActive())) {
                continue;
            }
            result.add(new GroupView(g.getId(), g.getName(), g.isRequired(), g.isMultiple(), g.getMinSelect(),
                    g.getMaxSelect(), g.getSortOrder(), g.isActive(),
                    productCounts == null ? null : productCounts.getOrDefault(g.getId(), 0L),
                    choicesByGroup.getOrDefault(g.getId(), List.of())));
        }
        return result;
    }
}
