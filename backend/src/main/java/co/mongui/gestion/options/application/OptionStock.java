package co.mongui.gestion.options.application;

import java.math.BigDecimal;

import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.options.domain.OptionChoice;

/**
 * Effective sold-out rule of an option (computed on every read, nothing stored, so it recovers by itself when the
 * article is restocked): the admin turned it off ("Agotado"), or it is linked to an article that is missing, inactive
 * or has less stock than one sale needs.
 */
public final class OptionStock {

    private OptionStock() {
    }

    public static boolean soldOut(OptionChoice choice, InventoryItem linked) {
        if (!choice.isAvailable()) {
            return true;
        }
        if (choice.getInventoryItemId() == null) {
            return false;
        }
        return linked == null || !linked.isActive() || linked.getQuantityOnHand().compareTo(choice.getUnitsPerSale()) < 0;
    }

    /** Same rule over plain values (used by tests and callers that already hold the numbers). */
    public static boolean soldOut(boolean available, boolean linkedToItem, boolean itemActive, BigDecimal onHand,
            BigDecimal unitsPerSale) {
        if (!available) {
            return true;
        }
        return linkedToItem && (!itemActive || onHand == null || onHand.compareTo(unitsPerSale) < 0);
    }
}
