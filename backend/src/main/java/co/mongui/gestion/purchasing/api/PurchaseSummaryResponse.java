package co.mongui.gestion.purchasing.api;

import java.time.LocalDate;

import co.mongui.gestion.purchasing.application.PurchaseService;

/** Fila del listado de compras. */
public record PurchaseSummaryResponse(Long id, Long supplierId, String supplierName, LocalDate date,
        String documentNumber, String status, long total, int lineCount) {

    static PurchaseSummaryResponse from(PurchaseService.Summary s) {
        var p = s.purchase();
        return new PurchaseSummaryResponse(p.getId(), p.getSupplierId(), s.supplierName(), p.getPurchaseDate(),
                p.getDocumentNumber(), p.getStatus().name(), p.getTotal(), s.lineCount());
    }
}
