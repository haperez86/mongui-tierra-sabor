package co.mongui.gestion.options.application;

import java.math.BigDecimal;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

/** JSON shapes shared with the frontend contract ({@code shared/options/option.model.ts}). */
public final class OptionViews {

    private OptionViews() {
    }

    /** One option. {@code soldOut} is the effective state: not available, or the linked article cannot cover a sale. */
    public record ChoiceView(Long id, String name, long extraPrice, int sortOrder, boolean available, boolean soldOut,
            Long inventoryItemId, BigDecimal unitsPerSale, boolean active) {
    }

    /** A group with its choices. {@code productCount} is only filled in the admin list. */
    public record GroupView(Long id, String name, boolean required, boolean multiple, int minSelect, int maxSelect,
            int sortOrder, boolean active, @JsonInclude(JsonInclude.Include.NON_NULL) Long productCount,
            List<ChoiceView> choices) {
    }

    /** Option chosen on an ordered line (frozen name and surcharge). */
    public record ItemOptionView(String groupName, String name, long extraPrice) {
    }
}
