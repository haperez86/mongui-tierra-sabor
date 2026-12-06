package co.mongui.gestion.cash.domain;

/** Resultado del arqueo según el signo de la diferencia (contado - esperado). */
public enum CashResult {
    EXACT,
    SHORTAGE,
    SURPLUS;

    public static CashResult of(long difference) {
        return difference == 0 ? EXACT : difference < 0 ? SHORTAGE : SURPLUS;
    }
}
