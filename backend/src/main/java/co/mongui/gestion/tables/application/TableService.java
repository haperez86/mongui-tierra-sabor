package co.mongui.gestion.tables.application;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/**
 * Administración de mesas: alta, capacidad, activar o desactivar, y acceso (QR y PIN). El token del QR y el PIN se
 * derivan con {@link TableSecrets}; aquí solo se suben sus versiones. El estado "ocupada" llega con las cuentas.
 */
@Service
public class TableService {

    public static final int MAX_NUMBER = 9999;
    public static final int MAX_CAPACITY = 99;
    public static final String NUMBER_TAKEN = "Ya existe una mesa activa con ese número.";
    public static final String NOT_FOUND = "La mesa no existe.";
    public static final String HAS_OPEN_ACCOUNT = "No se puede desactivar la mesa: tiene una cuenta activa (abierta o en proceso de cobro). "
            + "Cobra o cierra la cuenta primero.";

    /** Acceso de una mesa para el administrador: contenido del QR y PIN actuales, y estado del bloqueo del PIN. */
    public record Access(DiningTable table, String qrContent, String pin, boolean pinLocked,
            Instant pinLockedUntil) {
    }

    private final DiningTableRepository tables;
    private final TableSecrets secrets;
    private final TableOccupancy occupancy;
    private final Clock clock;

    public TableService(DiningTableRepository tables, TableSecrets secrets, TableOccupancy occupancy, Clock clock) {
        this.tables = tables;
        this.secrets = secrets;
        this.occupancy = occupancy;
        this.clock = clock;
    }

    /** Mesas por número. {@code activeOnly} deja solo las activas (lo que ven los no administradores). */
    @Transactional(readOnly = true)
    public List<DiningTable> list(boolean activeOnly) {
        return activeOnly ? tables.findActiveOrdered() : tables.findAllOrdered();
    }

    @Transactional
    public DiningTable create(Integer number, Integer capacity) {
        int checkedNumber = checkNumber(number);
        int checkedCapacity = checkCapacity(capacity);
        if (tables.existsByNumberAndActiveTrue(checkedNumber)) {
            throw numberTaken();
        }
        return saveChecked(new DiningTable(checkedNumber, checkedCapacity, clock.instant()));
    }

    @Transactional
    public DiningTable updateCapacity(long id, Integer capacity) {
        DiningTable table = findForUpdate(id);
        table.changeCapacity(checkCapacity(capacity));
        return table;
    }

    /**
     * Activa o desactiva. Cualquier cambio de estado invalida el QR anterior (nunca vuelve a ser válido), una sola vez
     * por operación. Reactivar con el número ya tomado por otra mesa activa → 409 {@code TABLE_NUMBER_TAKEN}.
     * Desactivar una mesa con una cuenta no cerrada (abierta o en cobro) → 409 {@code TABLE_HAS_OPEN_ACCOUNT}, sin
     * cambiar nada (ni el estado ni la versión del QR). Pedir el estado actual no cambia nada.
     */
    @Transactional
    public DiningTable setActive(long id, boolean active) {
        DiningTable table = findForUpdate(id);
        if (table.isActive() == active) {
            return table;
        }
        if (active && tables.existsByNumberAndActiveTrueAndIdNot(table.getNumber(), id)) {
            throw numberTaken();
        }
        if (!active && occupancy.occupiedTables().containsKey(id)) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "TABLE_HAS_OPEN_ACCOUNT", HAS_OPEN_ACCOUNT);
        }
        table.setActive(active);
        return saveChecked(table);
    }

    @Transactional(readOnly = true)
    public Access access(long id) {
        return accessOf(find(id));
    }

    /** Invalida el QR anterior y libera el bloqueo del PIN; el PIN actual se mantiene. */
    @Transactional
    public Access regenerateQr(long id) {
        DiningTable table = findForUpdate(id);
        table.regenerateQr();
        return accessOf(table);
    }

    /** Cambia el PIN y libera su bloqueo; el QR actual se mantiene. */
    @Transactional
    public Access regeneratePin(long id) {
        DiningTable table = findForUpdate(id);
        table.regeneratePin();
        return accessOf(table);
    }

    /** Acceso de todas las mesas activas, por número: lo que se imprime en la hoja de QR. */
    @Transactional(readOnly = true)
    public List<Access> qrSheet() {
        return tables.findActiveOrdered().stream().map(this::accessOf).toList();
    }

    @Transactional(readOnly = true)
    public DiningTable find(long id) {
        return tables.findById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    /** Para modificar: bloquea la fila y se serializa con los intentos de PIN de esa mesa. */
    private DiningTable findForUpdate(long id) {
        return tables.lockById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    private Access accessOf(DiningTable table) {
        String token = secrets.qrToken(table.getId(), table.getQrVersion());
        String pin = secrets.pin(table.getId(), table.getPinVersion());
        boolean locked = table.isPinLocked(clock.instant());
        return new Access(table, QrFormat.content(table.getNumber(), token), pin, locked,
                locked ? table.getPinLockedUntil() : null);
    }

    private DiningTable saveChecked(DiningTable table) {
        try {
            return tables.saveAndFlush(table);
        } catch (DataIntegrityViolationException e) {
            // Dos altas o reactivaciones simultáneas con el mismo número: ganó el índice único.
            throw numberTaken();
        }
    }

    private static BusinessException numberTaken() {
        return BusinessException.coded(HttpStatus.CONFLICT, "TABLE_NUMBER_TAKEN", NUMBER_TAKEN);
    }

    private static int checkNumber(Integer number) {
        if (number == null || number < 1 || number > MAX_NUMBER) {
            throw BusinessException.rule("El número de mesa debe ser un entero entre 1 y " + MAX_NUMBER + ".");
        }
        return number;
    }

    private static int checkCapacity(Integer capacity) {
        if (capacity == null || capacity < 1 || capacity > MAX_CAPACITY) {
            throw BusinessException.rule("La capacidad debe ser un entero entre 1 y " + MAX_CAPACITY + ".");
        }
        return capacity;
    }
}
