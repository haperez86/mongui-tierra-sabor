package co.mongui.gestion.reports.api;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import co.mongui.gestion.reports.application.SalesReportService;
import co.mongui.gestion.reports.application.SalesReportView;

/** Reports (E9-1): ADMIN only. Month ({@code AAAA-MM}) or {@code from}/{@code to} range; default is the current month. */
@RestController
@RequestMapping("/api/v1/reports")
class ReportController {

    private final SalesReportService sales;

    ReportController(SalesReportService sales) {
        this.sales = sales;
    }

    @GetMapping("/sales")
    @PreAuthorize("hasRole('ADMIN')")
    SalesReportView sales(@RequestParam(required = false) String month,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return sales.report(month, from, to);
    }
}
