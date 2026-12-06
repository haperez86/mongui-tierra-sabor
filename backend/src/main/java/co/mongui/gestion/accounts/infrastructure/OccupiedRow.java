package co.mongui.gestion.accounts.infrastructure;

/** Mesa con cuenta no cerrada y el nombre de su responsable. */
public record OccupiedRow(Long tableId, Long waiterId, String waiterName) {
}
