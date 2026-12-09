package co.mongui.gestion.purchasing.domain;

/** Estado de una compra. Solo DRAFT se edita o cancela; RECEIVED y CANCELLED son finales. */
public enum PurchaseStatus {
    DRAFT,
    RECEIVED,
    CANCELLED
}
