package co.mongui.gestion.reports.application;

import java.time.LocalDate;
import java.util.List;

/** GET /reports/sales: all amounts are whole pesos. */
public record SalesReportView(Period period, long accounts, long collected, long averageTicket,
        List<MethodSummary> paymentMethods, List<TopProduct> topProducts, Kitchen kitchen, long writtenOffAccounts, long writtenOffTotal) {

    public record Period(String month, LocalDate from, LocalDate to) {
    }

    public record MethodSummary(String code, String name, long payments, long total) {
    }

    public record TopProduct(long productId, String name, long units, long value) {
    }

    /** Minutes rounded to one decimal; {@code dishes == 0} means there is no data. */
    public record Kitchen(long dishes, double averageMinutes, double maxMinutes) {
    }
}
