package co.mongui.gestion.inventory.domain;

/**
 * Unidades en las que el usuario puede teclear una cantidad. Todo se guarda en la unidad base del artículo: estas
 * unidades solo se convierten al entrar. {@code LB} es la libra comercial configurada para Monguí (por defecto 500 g).
 */
public enum InputUnit {
    G(UnitType.GRAM, "g"),
    KG(UnitType.GRAM, "kg"),
    LB(UnitType.GRAM, "lb"),
    ML(UnitType.MILLILITER, "ml"),
    L(UnitType.MILLILITER, "l"),
    UNIT(UnitType.UNIT, "unidad");

    private final UnitType unitType;
    private final String label;

    InputUnit(UnitType unitType, String label) {
        this.unitType = unitType;
        this.label = label;
    }

    /** Tipo de unidad base con el que es compatible. */
    public UnitType unitType() {
        return unitType;
    }

    public String label() {
        return label;
    }
}
