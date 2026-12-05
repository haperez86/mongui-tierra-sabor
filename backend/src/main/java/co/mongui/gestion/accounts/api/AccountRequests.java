package co.mongui.gestion.accounts.api;

import jakarta.validation.constraints.NotNull;

/** Cuerpos de las solicitudes de cuentas. */
final class AccountRequests {

    private AccountRequests() {
    }

    /** Abrir cuenta en una mesa. */
    record Open(@NotNull Long tableId) {
    }
}
