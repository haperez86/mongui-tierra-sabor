package co.mongui.gestion.options.application;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.options.domain.OptionGroup;
import co.mongui.gestion.options.domain.ProductOptionGroup;
import co.mongui.gestion.options.infrastructure.OptionChoiceRepository;
import co.mongui.gestion.options.infrastructure.OptionGroupRepository;
import co.mongui.gestion.options.infrastructure.ProductOptionGroupRepository;
import co.mongui.gestion.shared.error.BusinessException;

/** Assigns option groups to a product (ordered). The same group can be reused by many products. */
@Service
public class ProductOptionService {

    public static final String GROUP_INVALID = "Selecciona grupos de opciones activos y sin repetir.";

    private final OptionGroupRepository groups;
    private final OptionChoiceRepository choices;
    private final ProductOptionGroupRepository links;

    public ProductOptionService(OptionGroupRepository groups, OptionChoiceRepository choices,
            ProductOptionGroupRepository links) {
        this.groups = groups;
        this.choices = choices;
        this.links = links;
    }

    /**
     * Replaces the groups of the product with {@code groupIds} (in that order); {@code null} leaves them unchanged and an
     * empty list clears them. A group must exist, be active, appear once, and a required group needs at least one active
     * choice (and a multiple group at least {@code minSelect} of them) or it could never be satisfied.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void assign(long productId, List<Long> groupIds) {
        if (groupIds == null) {
            return;
        }
        Set<Long> seen = new HashSet<>();
        for (Long id : groupIds) {
            if (id == null || !seen.add(id)) {
                throw BusinessException.rule(GROUP_INVALID);
            }
        }
        Map<Long, OptionGroup> byId = groups.findAllById(groupIds).stream()
                .collect(Collectors.toMap(OptionGroup::getId, Function.identity()));
        for (Long id : groupIds) {
            OptionGroup group = byId.get(id);
            if (group == null || !group.isActive()) {
                throw BusinessException.rule(GROUP_INVALID);
            }
            long active = choices.countByGroupIdAndActiveTrue(id);
            if (group.isRequired() && active < Math.max(1, group.getMinSelect())) {
                throw BusinessException.rule("El grupo «" + group.getName()
                        + "» es obligatorio y no tiene suficientes opciones activas para asignarlo.");
            }
        }
        links.deleteByProduct(productId);
        List<ProductOptionGroup> created = new ArrayList<>();
        for (int i = 0; i < groupIds.size(); i++) {
            created.add(new ProductOptionGroup(productId, groupIds.get(i), i));
        }
        links.saveAll(created);
    }
}
