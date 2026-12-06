package co.mongui.gestion.tables.application;

import java.time.Clock;
import java.time.Instant;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/**
 * Verifica el PIN de una mesa y lleva el contador de fallos y el bloqueo de forma atómica: la fila de la mesa se bloquea
 * (FOR UPDATE) mientras se decide, así intentos simultáneos se serializan y no hay más intentos que el máximo. Devuelve
 * un resultado en vez de lanzar una excepción: si el intento fallido lanzara dentro de esta transacción, se desharía y
 * el contador de fallos no quedaría guardado.
 *
 * <p>Con la mesa bloqueada no se compara el PIN (ni siquiera el correcto) y el bloqueo no se extiende. Una mesa
 * desactivada responde {@code INACTIVE} sin comparar el PIN. Un número que no existe da {@code INVALID}, igual que un PIN
 * equivocado.
 */
@Service
public class TablePinGuard {

    /** Resultado de un intento. */
    public enum Result {
        OK, INVALID, LOCKED, INACTIVE
    }

    /** Resultado y la mesa (solo con {@code OK}). */
    public record Outcome(Result result, DiningTable table) {
    }

    private final DiningTableRepository tables;
    private final TableSecrets secrets;
    private final TableProperties properties;
    private final Clock clock;

    public TablePinGuard(DiningTableRepository tables, TableSecrets secrets, TableProperties properties,
            Clock clock) {
        this.tables = tables;
        this.secrets = secrets;
        this.properties = properties;
        this.clock = clock;
    }

    @Transactional
    public Outcome attempt(int number, String pin) {
        DiningTable table = tables.lockActiveByNumber(number).orElse(null);
        if (table == null) {
            return new Outcome(tables.existsByNumberAndActiveFalse(number) ? Result.INACTIVE : Result.INVALID, null);
        }
        Instant now = clock.instant();
        if (table.isPinLocked(now)) {
            return new Outcome(Result.LOCKED, null);
        }
        if (table.getPinLockedUntil() != null) {
            // El bloqueo ya venció: se empieza de cero.
            table.releasePinLock();
        }
        String expected = secrets.pin(table.getId(), table.getPinVersion());
        if (TableSecrets.matches(expected, pin)) {
            table.releasePinLock();
            return new Outcome(Result.OK, table);
        }
        table.registerPinFailure(properties.pinMaxFailures(), now.plus(properties.pinLockout()));
        return new Outcome(table.isPinLocked(now) ? Result.LOCKED : Result.INVALID, null);
    }
}
