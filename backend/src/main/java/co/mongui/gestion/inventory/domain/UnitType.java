package co.mongui.gestion.inventory.domain;

/**
 * Qué cuenta el entero de existencias de un artículo. Las cantidades siempre son enteras en esta unidad base
 * (1 kg = 1000 g, 1 l = 1000 ml), que también usarán las recetas. La etiqueta de gramos y mililitros es fija; la de
 * unidades es libre ("botella", "porción").
 */
public enum UnitType {
    UNIT(null),
    GRAM("g"),
    MILLILITER("ml");

    private final String fixedLabel;

    UnitType(String fixedLabel) {
        this.fixedLabel = fixedLabel;
    }

    /** Etiqueta fija, o {@code null} si la unidad se rotula libremente. */
    public String fixedLabel() {
        return fixedLabel;
    }
}
