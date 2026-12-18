package co.mongui.gestion.options.application;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.options.application.OptionViews.ItemOptionView;
import co.mongui.gestion.options.infrastructure.CommandItemOptionRepository;

/** Reads the frozen options of ordered lines, in one query for a whole list of lines. */
@Service
public class ItemOptionReader {

    private final CommandItemOptionRepository options;

    public ItemOptionReader(CommandItemOptionRepository options) {
        this.options = options;
    }

    /** Options per command item id; items without options are simply absent from the map. */
    @Transactional(readOnly = true)
    public Map<Long, List<ItemOptionView>> byItems(Collection<Long> commandItemIds) {
        Map<Long, List<ItemOptionView>> result = new HashMap<>();
        if (commandItemIds.isEmpty()) {
            return result;
        }
        options.findByCommandItemIdInOrderByIdAsc(commandItemIds).forEach(o -> result
                .computeIfAbsent(o.getCommandItemId(), k -> new ArrayList<>())
                .add(new ItemOptionView(o.getGroupName(), o.getOptionName(), o.getExtraPrice())));
        return result;
    }
}
