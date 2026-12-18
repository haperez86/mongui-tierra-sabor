package co.mongui.gestion.purchasing.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import co.mongui.gestion.inventory.application.UnitConversion;
import co.mongui.gestion.purchasing.application.PurchaseService;

/**
 * Compra con sus líneas. Los costos son de adquisición, en pesos; {@code baseQuantity} es lo que entró al inventario
 * (nulo mientras sea un borrador).
 */
public record PurchaseResponse(Long id, Long supplierId, String supplierName, LocalDate date, String documentNumber,
        String notes, String status, long total, List<Line> lines, Instant createdAt, String createdBy,
        Instant receivedAt, String receivedBy, Instant cancelledAt, String cancelledBy) {

    public record Line(Long id, int lineNumber, Long inventoryItemId, String itemName, Long presentationId,
            BigDecimal quantity, String unit, String unitLabel, BigDecimal baseQuantity, long unitCost, long subtotal) {
    }

    static PurchaseResponse from(PurchaseService.Detail d) {
        var p = d.purchase();
        return new PurchaseResponse(p.getId(), p.getSupplierId(), d.supplierName(), p.getPurchaseDate(),
                p.getDocumentNumber(), p.getNotes(), p.getStatus().name(), p.getTotal(),
                d.lines().stream()
                        .map(v -> new Line(v.line().getId(), v.line().getLineNumber(), v.line().getInventoryItemId(),
                                v.itemName(), v.line().getPresentationId(), v.line().getQuantity(),
                                v.line().getInputUnit() == null ? null : v.line().getInputUnit().name(),
                                v.line().getUnitLabel(), v.line().getBaseQuantity() == null ? null
                                        : UnitConversion.normalized(v.line().getBaseQuantity()),
                                v.line().getUnitCost(),
                                v.line().getSubtotal()))
                        .toList(),
                p.getCreatedAt(), d.createdByName(), p.getReceivedAt(), d.receivedByName(), p.getCancelledAt(),
                d.cancelledByName());
    }
}
