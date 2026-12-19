package co.mongui.gestion.accounts.infrastructure;

import co.mongui.gestion.accounts.domain.ItemStatus;

/** Plato no cancelado de una cuenta, sin cargarlo como entidad: su id, su estado y su valor (precio por cantidad). */
public record LiveItemRow(Long id, ItemStatus status, long subtotal) {
}
