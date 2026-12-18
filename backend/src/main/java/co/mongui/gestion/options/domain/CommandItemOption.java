package co.mongui.gestion.options.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Frozen snapshot of an option chosen on an ordered line: names and surcharge at the moment of the order, so editing
 * the menu later never changes history. Immutable once written.
 */
@Entity
@Table(name = "command_item_option")
public class CommandItemOption {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "command_item_id", nullable = false, updatable = false)
    private Long commandItemId;

    @Column(name = "option_id", updatable = false)
    private Long optionId;

    @Column(name = "group_name", nullable = false, updatable = false)
    private String groupName;

    @Column(name = "option_name", nullable = false, updatable = false)
    private String optionName;

    @Column(name = "extra_price", nullable = false, updatable = false)
    private long extraPrice;

    protected CommandItemOption() {
    }

    public CommandItemOption(Long commandItemId, Long optionId, String groupName, String optionName, long extraPrice) {
        this.commandItemId = commandItemId;
        this.optionId = optionId;
        this.groupName = groupName;
        this.optionName = optionName;
        this.extraPrice = extraPrice;
    }

    public Long getId() {
        return id;
    }

    public Long getCommandItemId() {
        return commandItemId;
    }

    public Long getOptionId() {
        return optionId;
    }

    public String getGroupName() {
        return groupName;
    }

    public String getOptionName() {
        return optionName;
    }

    public long getExtraPrice() {
        return extraPrice;
    }
}
