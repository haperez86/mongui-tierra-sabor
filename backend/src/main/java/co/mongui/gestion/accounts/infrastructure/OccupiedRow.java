package co.mongui.gestion.accounts.infrastructure;

/** Mesa con cuenta viva, su responsable y la cuenta (id, versión de lo cobrable y ticket). */
public record OccupiedRow(Long tableId, Long waiterId, String waiterName, Long accountId, long version,
        long ticketNumber) {
}
