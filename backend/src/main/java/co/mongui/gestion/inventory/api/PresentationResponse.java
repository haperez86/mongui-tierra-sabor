package co.mongui.gestion.inventory.api;

import java.math.BigDecimal;
import co.mongui.gestion.inventory.application.PresentationService;
import co.mongui.gestion.inventory.application.UnitConversion;

/** Presentación de compra: cuántas unidades base trae y esa cantidad en texto ("50 kg"). */
public record PresentationResponse(Long id, Long itemId, String name, BigDecimal baseQuantity, String baseLabel,
        boolean active) {

    public static PresentationResponse from(PresentationService.PresentationView view) {
        var p = view.presentation();
        var item = view.item();
        return new PresentationResponse(p.getId(), p.getItemId(), p.getName(), UnitConversion.normalized(p.getBaseQuantity()),
                UnitConversion.describe(item.getUnitType(), item.getUnit(), p.getBaseQuantity()), p.isActive());
    }
}
