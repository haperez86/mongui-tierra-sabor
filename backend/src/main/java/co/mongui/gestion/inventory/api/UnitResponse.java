package co.mongui.gestion.inventory.api;

import co.mongui.gestion.inventory.application.UnitConversion;

/** Unidad que se puede teclear, a qué tipo de unidad base pertenece y cuántas unidades base vale. */
public record UnitResponse(String unit, String unitType, long factor) {

    public static UnitResponse from(UnitConversion.UnitInfo info) {
        return new UnitResponse(info.unit().name(), info.unitType().name(), info.factor());
    }
}
