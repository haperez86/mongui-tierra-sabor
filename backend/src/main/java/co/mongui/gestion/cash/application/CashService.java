package co.mongui.gestion.cash.application;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.cash.domain.CashCount;
import co.mongui.gestion.cash.domain.CashMethodReport;
import co.mongui.gestion.cash.domain.CashMovement;
import co.mongui.gestion.cash.domain.CashMovementType;
import co.mongui.gestion.cash.domain.CashResult;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.domain.CashSessionStatus;
import co.mongui.gestion.cash.infrastructure.CashCountRepository;
import co.mongui.gestion.cash.infrastructure.CashMethodReportRepository;
import co.mongui.gestion.cash.infrastructure.CashMovementRepository;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.payments.domain.PaymentMethod;
import co.mongui.gestion.payments.infrastructure.PaymentMethodRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Apertura, movimientos, arqueo y cierre del turno de caja, portado de {@code CashService} de La Cava con importes en
 * pesos enteros y sin confirmación de cuentas abiertas.
 *
 * <p>Conciliación por medio: los medios que no son efectivo (Nequi, Daviplata, transferencia, tarjeta...) se concilian
 * aparte del cajón. Las ventas salen de las líneas de pago del turno y el administrador registra el valor que verificó
 * en cada medio; la diferencia es verificado - ventas. Nada de esto entra en el efectivo esperado, el contado ni la
 * diferencia de efectivo, y no bloquea el cierre. Un medio sin verificar queda "sin verificar" (nulo), no en cero.
 *
 * <p>Efectivo esperado = base + cobros en efectivo del turno + ingresos - egresos. Todas las operaciones sobre el
 * turno lo bloquean (FOR UPDATE), como el cobro: se serializan entre sí. El cierre exige un arqueo guardado y vigente:
 * si el esperado cambió después del conteo (un cobro o un movimiento), {@code COUNT_STALE}. Las diferencias no
 * bloquean el cierre; se registran.
 */
@Service
public class CashService {

    public static final String ALREADY_OPEN = "Ya hay una caja abierta. Ciérrala antes de abrir otra.";
    public static final String NOT_OPEN = "No hay una caja abierta.";
    public static final String OUT_ABOVE_EXPECTED = "La salida supera el efectivo esperado en caja.";
    public static final String COUNT_REQUIRED = "Realiza el arqueo antes de cerrar la caja.";
    public static final String COUNT_STALE = "Hubo movimientos o cobros después del conteo. Vuelve a guardar el conteo "
            + "para reconfirmar el arqueo antes de cerrar la caja.";
    public static final String INVALID_DENOMINATION = "El arqueo incluye una denominación no válida.";
    public static final String DUPLICATE_DENOMINATION = "El arqueo tiene denominaciones repetidas.";
    public static final String NEGATIVE_QUANTITY = "La cantidad contada no puede ser negativa.";
    public static final String OBSERVATIONS_TOO_LONG = "Las observaciones admiten máximo 500 caracteres.";
    public static final String INVALID_METHOD = "El medio de pago no es un medio electrónico activo que se pueda conciliar.";
    public static final String DUPLICATE_METHOD = "El arqueo tiene medios electrónicos repetidos.";
    public static final String INVALID_REPORTED = "El valor verificado debe ser un entero de 0 en adelante.";
    public static final int OBSERVATIONS_MAX = 500;
    public static final int REASON_MAX = 120;
    /** Tope de importes en pesos, el mismo de los pagos. */
    public static final long MAX_AMOUNT = 999_999_999_999L;

    /** Denominaciones del arqueo en pesos (las mismas de La Cava). */
    public static final List<Integer> DENOMINATIONS = List.of(
            100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000, 500, 200, 100, 50);

    /** Una línea del conteo: denominación y cantidad. */
    public record CountLine(int denomination, int quantity) {
    }

    /**
     * Turno con su resumen. {@code countedCash}, {@code difference} y {@code result} son nulos mientras no haya un
     * arqueo guardado; en un turno cerrado salen de lo guardado al cierre. {@code names} resuelve los ids de usuario.
     * {@code closeRequired}: el turno sigue abierto y es de una jornada anterior ({@link StaleShiftPolicy}).
     */
    public record Detail(CashSession session, long cashSales, long cashIn, long cashOut, long expectedCash,
            Long countedCash, Long difference, CashResult result, boolean countStale, List<CashCount> counts,
            List<CashMovement> movements, Map<Long, String> names, List<MethodReconciliation> methods,
            boolean closeRequired) {
    }

    /** Valor que el administrador verificó de un medio electrónico (código del medio y pesos enteros). */
    public record MethodReportLine(String methodCode, long reportedAmount) {
    }

    /** Conciliación de un medio electrónico. {@code reported} y {@code difference} son nulos si no se verificó. */
    public record MethodReconciliation(String code, String name, long sales, Long reported, Long difference) {
    }

    private final CashSessionRepository sessions;
    private final CashMovementRepository movements;
    private final CashCountRepository counts;
    private final CashMethodReportRepository methodReports;
    private final PaymentMethodRepository paymentMethods;
    private final AppUserRepository users;
    private final StaleShiftPolicy staleShift;
    private final Clock clock;

    public CashService(CashSessionRepository sessions, CashMovementRepository movements, CashCountRepository counts,
            CashMethodReportRepository methodReports, PaymentMethodRepository paymentMethods, AppUserRepository users,
            StaleShiftPolicy staleShift, Clock clock) {
        this.sessions = sessions;
        this.movements = movements;
        this.counts = counts;
        this.methodReports = methodReports;
        this.paymentMethods = paymentMethods;
        this.users = users;
        this.staleShift = staleShift;
        this.clock = clock;
    }

    /** Abre la caja con la base inicial (0 o más). 409 si ya hay una abierta. */
    @Transactional
    public Detail open(long openingAmount, long userId) {
        if (openingAmount < 0 || openingAmount > MAX_AMOUNT) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "La base inicial debe ser un entero de 0 en adelante.");
        }
        if (sessions.findOpen().isPresent()) {
            throw alreadyOpen();
        }
        CashSession session = CashSession.open(openingAmount, userId, clock.instant());
        try {
            // El índice único parcial resuelve la carrera de dos aperturas simultáneas.
            session = sessions.saveAndFlush(session);
        } catch (DataIntegrityViolationException e) {
            throw alreadyOpen();
        }
        return detail(session, List.of());
    }

    /** La caja abierta con su resumen, o vacío si está cerrada. */
    @Transactional(readOnly = true)
    public Optional<Detail> current() {
        return sessions.findOpen().map(s -> detail(s, counts.findByCashSessionIdOrderByDenominationDesc(s.getId())));
    }

    /** Registra un ingreso o egreso con concepto. Un egreso no puede superar el efectivo esperado. */
    @Transactional
    public CashMovement addMovement(CashMovementType type, long amount, String rawReason, long userId) {
        CashSession session = lockOpen();
        String reason = rawReason == null ? "" : rawReason.trim();
        if (reason.isEmpty() || reason.length() > REASON_MAX) {
            throw new BusinessException(HttpStatus.BAD_REQUEST,
                    "Indica el concepto del movimiento (máximo " + REASON_MAX + " caracteres).");
        }
        if (amount < 1 || amount > MAX_AMOUNT) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "El valor debe ser un entero de 1 en adelante.");
        }
        if (type == CashMovementType.OUT && amount > expectedCash(session)) {
            throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "OUT_ABOVE_EXPECTED", OUT_ABOVE_EXPECTED);
        }
        return movements.save(new CashMovement(session.getId(), type, amount, reason, userId, clock.instant()));
    }

    /**
     * Guarda (o reemplaza) el conteo por denominación del turno abierto y registra el efectivo esperado de ese
     * momento. Devuelve contado, esperado y diferencia. Las denominaciones no indicadas quedan en 0. {@code reports}
     * es el valor verificado por medio electrónico: {@code null} no toca los guardados; una lista reemplaza el conjunto
     * (un medio ausente queda "sin verificar"). Todo se valida antes de guardar algo.
     */
    @Transactional
    public Detail saveCount(List<CountLine> lines, String rawObservations, List<MethodReportLine> reports) {
        CashSession session = lockOpen();
        String observations = observations(rawObservations);
        Map<String, Long> reported = reports == null ? null : validReports(reports);
        Map<Integer, Integer> quantities = new HashMap<>();
        for (CountLine line : lines) {
            if (!DENOMINATIONS.contains(line.denomination())) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, INVALID_DENOMINATION);
            }
            if (line.quantity() < 0) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, NEGATIVE_QUANTITY);
            }
            if (quantities.putIfAbsent(line.denomination(), line.quantity()) != null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, DUPLICATE_DENOMINATION);
            }
        }
        long counted = DENOMINATIONS.stream().mapToLong(d -> (long) d * quantities.getOrDefault(d, 0)).sum();
        if (counted > MAX_AMOUNT) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "El efectivo contado supera el máximo permitido.");
        }
        Map<Integer, CashCount> existing = counts.findByCashSessionIdOrderByDenominationDesc(session.getId()).stream()
                .collect(Collectors.toMap(CashCount::getDenomination, c -> c));
        List<CashCount> saved = new ArrayList<>();
        for (int denomination : DENOMINATIONS) {
            int quantity = quantities.getOrDefault(denomination, 0);
            CashCount row = existing.get(denomination);
            if (row == null) {
                row = new CashCount(session.getId(), denomination, quantity);
            } else {
                row.setQuantity(quantity);
            }
            saved.add(row);
        }
        counts.saveAll(saved);
        if (reported != null) {
            replaceReports(session.getId(), reported);
        }
        session.recordCount(observations, clock.instant(), expectedCash(session));
        return detail(session, saved);
    }

    /**
     * Cierra la caja con el último conteo guardado. Sin conteo: {@code 409 COUNT_REQUIRED}; si el esperado cambió
     * después del conteo: {@code 409 COUNT_STALE}. La diferencia (sobrante o faltante) no bloquea: queda registrada.
     */
    @Transactional
    public Detail close(long userId) {
        CashSession session = lockOpen();
        List<CashCount> saved = counts.findByCashSessionIdOrderByDenominationDesc(session.getId());
        if (session.getCountSavedAt() == null || saved.isEmpty()) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "COUNT_REQUIRED", COUNT_REQUIRED);
        }
        long expected = expectedCash(session);
        if (session.getCountExpected() == null || session.getCountExpected() != expected) {
            throw new BusinessException(HttpStatus.CONFLICT, COUNT_STALE,
                    Map.of("code", "COUNT_STALE", "expected", expected));
        }
        session.close(userId, clock.instant(), expected, counted(saved));
        return detail(session, saved);
    }

    /** Valida el valor verificado por medio: medio electrónico activo, sin repetir, entero de 0 al tope. */
    private Map<String, Long> validReports(List<MethodReportLine> reports) {
        Map<String, Long> out = new HashMap<>();
        for (MethodReportLine line : reports) {
            if (line.reportedAmount() < 0 || line.reportedAmount() > MAX_AMOUNT) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, INVALID_REPORTED);
            }
            if (out.putIfAbsent(line.methodCode(), line.reportedAmount()) != null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, DUPLICATE_METHOD);
            }
        }
        Map<String, PaymentMethod> known = paymentMethods.findByCodeIn(out.keySet()).stream()
                .collect(Collectors.toMap(PaymentMethod::getCode, m -> m));
        for (String code : out.keySet()) {
            PaymentMethod method = known.get(code);
            if (method == null || !method.isActive() || method.isCash()) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, INVALID_METHOD);
            }
        }
        return out;
    }

    private void replaceReports(Long sessionId, Map<String, Long> reported) {
        Map<String, CashMethodReport> existing = methodReports.findByCashSessionId(sessionId).stream()
                .collect(Collectors.toMap(CashMethodReport::getMethodCode, r -> r));
        existing.forEach((code, row) -> {
            if (!reported.containsKey(code)) {
                methodReports.delete(row);
            }
        });
        reported.forEach((code, amount) -> {
            CashMethodReport row = existing.get(code);
            if (row == null) {
                methodReports.save(new CashMethodReport(sessionId, code, amount));
            } else {
                row.setReportedAmount(amount);
            }
        });
    }

    /**
     * Conciliación por medio electrónico: los medios activos que no son efectivo más los que tuvieron ventas en el
     * turno aunque hoy estén inactivos. Ventas de las líneas de pago (inmutables), verificado de lo guardado.
     */
    private List<MethodReconciliation> reconciliation(Long sessionId) {
        if (sessionId == null) {
            return List.of();
        }
        Map<String, Long> sales = new HashMap<>();
        sessions.sumElectronicPaymentsByMethod(sessionId)
                .forEach(r -> sales.put((String) r[0], ((Number) r[1]).longValue()));
        Map<String, Long> reported = new HashMap<>();
        methodReports.findByCashSessionId(sessionId).forEach(r -> reported.put(r.getMethodCode(), r.getReportedAmount()));
        List<PaymentMethod> methods = paymentMethods.findAll().stream()
                .filter(m -> !m.isCash() && (m.isActive() || sales.containsKey(m.getCode()) || reported.containsKey(m.getCode())))
                .sorted(java.util.Comparator.comparingInt(PaymentMethod::getSortOrder).thenComparing(PaymentMethod::getCode))
                .toList();
        return methods.stream().map(m -> {
            long sold = sales.getOrDefault(m.getCode(), 0L);
            Long rep = reported.get(m.getCode());
            return new MethodReconciliation(m.getCode(), m.getName(), sold, rep, rep == null ? null : rep - sold);
        }).toList();
    }

    /** Un turno (abierto o cerrado) con sus movimientos y conteo; 404 si no existe. */
    @Transactional(readOnly = true)
    public Detail detailOf(long id) {
        CashSession session = sessions.findById(id).orElseThrow(() -> BusinessException.notFound("No existe el turno de caja."));
        return detail(session, counts.findByCashSessionIdOrderByDenominationDesc(id));
    }

    private CashSession lockOpen() {
        return sessions.lockOpen().orElseThrow(() -> BusinessException.coded(HttpStatus.CONFLICT, "CASH_NOT_OPEN", NOT_OPEN));
    }

    private static BusinessException alreadyOpen() {
        return BusinessException.coded(HttpStatus.CONFLICT, "CASH_ALREADY_OPEN", ALREADY_OPEN);
    }

    /** Observaciones recortadas, vacías = {@code null}, máximo 500 caracteres. */
    private static String observations(String raw) {
        String text = raw == null ? "" : raw.trim();
        if (text.length() > OBSERVATIONS_MAX) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, OBSERVATIONS_TOO_LONG);
        }
        return text.isEmpty() ? null : text;
    }

    /** Efectivo esperado: base + cobros en efectivo del turno + ingresos - egresos. Dentro de la transacción que bloquea el turno. */
    private long expectedCash(CashSession session) {
        return session.getOpeningAmount() + sessions.sumCashPayments(session.getId())
                + movements.sumBySessionAndType(session.getId(), CashMovementType.IN)
                - movements.sumBySessionAndType(session.getId(), CashMovementType.OUT);
    }

    private static long counted(List<CashCount> rows) {
        return rows.stream().mapToLong(CashCount::subtotal).sum();
    }

    private Detail detail(CashSession session, List<CashCount> savedCounts) {
        Long id = session.getId();
        long cashSales = sessions.sumCashPayments(id);
        long cashIn = movements.sumBySessionAndType(id, CashMovementType.IN);
        long cashOut = movements.sumBySessionAndType(id, CashMovementType.OUT);
        boolean closed = session.getStatus() == CashSessionStatus.CLOSED;
        long expected = closed ? session.getExpectedCash() : session.getOpeningAmount() + cashSales + cashIn - cashOut;
        Long countedCash = closed ? session.getCountedCash()
                : (session.getCountSavedAt() == null || savedCounts.isEmpty() ? null : counted(savedCounts));
        Long difference = closed ? session.getDifference() : (countedCash == null ? null : countedCash - expected);
        boolean stale = !closed && session.getCountSavedAt() != null
                && (session.getCountExpected() == null || session.getCountExpected() != expected);
        List<CashMovement> moves = id == null ? List.of() : movements.findByCashSessionIdOrderByCreatedAtAscIdAsc(id);
        return new Detail(session, cashSales, cashIn, cashOut, expected, countedCash, difference,
                difference == null ? null : CashResult.of(difference), stale, savedCounts, moves, names(session, moves),
                reconciliation(id), staleShift.closeRequired(session));
    }

    private Map<Long, String> names(CashSession session, List<CashMovement> moves) {
        List<Long> ids = new ArrayList<>();
        ids.add(session.getOpenedBy());
        if (session.getClosedBy() != null) {
            ids.add(session.getClosedBy());
        }
        moves.forEach(m -> ids.add(m.getUserId()));
        Map<Long, String> names = new HashMap<>();
        users.findAllById(ids.stream().distinct().toList()).forEach(u -> names.put(u.getId(), nameOf(u)));
        return names;
    }

    private static String nameOf(AppUser user) {
        return user.getFullName();
    }
}
