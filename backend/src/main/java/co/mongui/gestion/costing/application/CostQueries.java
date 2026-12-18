package co.mongui.gestion.costing.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

/** Lectura de las compras recibidas que sirven de fuente del costo. Solo consulta: no escribe nada. */
public interface CostQueries {

    /**
     * Última compra recibida de cada artículo (por fecha de recepción y, a igualdad, por número de compra), solo de
     * artículos que alguna vez se recibieron. Un artículo sin compras recibidas no aparece.
     */
    Map<Long, PurchaseCost> lastReceivedCosts();

    /**
     * Línea de compra recibida: {@code unitCost} son pesos por la unidad en que se compró ({@code quantity} de ellas),
     * y {@code baseQuantity} lo que esa línea sumó al inventario en unidad base.
     */
    record PurchaseCost(long itemId, long purchaseId, Instant receivedAt, long unitCost, BigDecimal quantity,
            BigDecimal baseQuantity) {

        /** Atajo para una cantidad base entera. */
        PurchaseCost(long itemId, long purchaseId, Instant receivedAt, long unitCost, BigDecimal quantity,
                long baseQuantity) {
            this(itemId, purchaseId, receivedAt, unitCost, quantity, BigDecimal.valueOf(baseQuantity));
        }

        /** Pesos por unidad base: {@code unitCost * quantity / baseQuantity}, sin redondear. */
        public BigDecimal costPerBase() {
            return BigDecimal.valueOf(unitCost).multiply(quantity)
                    .divide(baseQuantity, java.math.MathContext.DECIMAL128);
        }
    }
}
