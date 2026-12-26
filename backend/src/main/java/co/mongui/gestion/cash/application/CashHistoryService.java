package co.mongui.gestion.cash.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Stream;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.cash.domain.CashMovement;
import co.mongui.gestion.cash.domain.CashMovementType;
import co.mongui.gestion.cash.domain.CashResult;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.domain.CashSessionStatus;
import co.mongui.gestion.cash.infrastructure.CashMovementRepository;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Historial de caja del administrador (Fase 7C): los turnos abiertos en un rango de días de negocio y los movimientos de
 * efectivo de todos ellos, del más reciente al más antiguo, paginados. Solo lectura. En un turno cerrado, esperado,
 * contado y diferencia son los registrados al cerrar; en el abierto el esperado es el del momento y no hay contado. Las
 * ventas en efectivo, ingresos y egresos se agregan de los pagos y movimientos del turno, sin una consulta por turno. Lo
 * anulado no aparece. El detalle con movimientos y conteo es {@link CashService#detailOf(long)}.
 */
@Service
public class CashHistoryService {

    public static final int DEFAULT_DAYS = 30;
    public static final int MAX_DAYS = 366;
    public static final int MAX_PAGE_SIZE = 50;
    public static final int DEFAULT_PAGE_SIZE = 20;

    /** Estados que se pueden consultar; un turno anulado no está en ninguno. */
    public enum StatusFilter {
        CLOSED(List.of(CashSessionStatus.CLOSED)),
        OPEN(List.of(CashSessionStatus.OPEN)),
        ALL(List.of(CashSessionStatus.OPEN, CashSessionStatus.CLOSED));

        private final List<CashSessionStatus> statuses;

        StatusFilter(List<CashSessionStatus> statuses) {
            this.statuses = statuses;
        }
    }

    /** Un turno del historial. {@code result} sale de la diferencia guardada; el turno abierto no tiene. */
    public record Row(CashSession session, long cashSales, long cashIn, long cashOut, long expectedCash,
            CashResult result, String openedBy, String closedBy) {
    }

    public record Result(List<Row> rows, int page, int size, long totalElements, int totalPages) {
    }

    public record MovementRow(CashMovement movement, String userName) {
    }

    public record Movements(List<MovementRow> rows, int page, int size, long totalElements, int totalPages) {
    }

    /** Rango de días de negocio ya convertido a instantes: [from, to). */
    private record Range(Instant from, Instant to) {
    }

    private final CashSessionRepository sessions;
    private final CashMovementRepository movements;
    private final AppUserRepository users;
    private final Clock clock;
    private final ZoneId businessZone;

    public CashHistoryService(CashSessionRepository sessions, CashMovementRepository movements, AppUserRepository users,
            Clock clock, ZoneId businessZone) {
        this.sessions = sessions;
        this.movements = movements;
        this.users = users;
        this.clock = clock;
        this.businessZone = businessZone;
    }

    /**
     * @param status turnos cerrados, el abierto o ambos
     * @param from primer día (inclusivo); nulo = {@value #DEFAULT_DAYS} días hasta {@code to}
     * @param to último día (inclusivo); nulo = hoy
     * @param page página desde 0
     * @param size turnos por página, de 1 a {@value #MAX_PAGE_SIZE}
     */
    @Transactional(readOnly = true)
    public Result search(StatusFilter status, LocalDate from, LocalDate to, int page, int size) {
        Range range = range(from, to, page, size);
        Page<CashSession> found = sessions.findOpenedBetween(status.statuses, range.from(), range.to(),
                PageRequest.of(page, size));
        List<Long> ids = found.getContent().stream().map(CashSession::getId).toList();
        if (ids.isEmpty()) {
            return new Result(List.of(), page, size, found.getTotalElements(), found.getTotalPages());
        }
        Map<Long, Long> sales = new HashMap<>();
        sessions.sumCashPaymentsBySession(ids).forEach(r -> sales.put(((Number) r[0]).longValue(), ((Number) r[1]).longValue()));
        Map<Long, Long> in = new HashMap<>();
        Map<Long, Long> out = new HashMap<>();
        movements.sumBySessionsAndType(ids).forEach(r -> {
            Map<Long, Long> target = r[1] == CashMovementType.IN ? in : out;
            target.put(((Number) r[0]).longValue(), ((Number) r[2]).longValue());
        });
        Map<Long, String> names = names(found.getContent().stream()
                .flatMap(s -> Stream.of(s.getOpenedBy(), s.getClosedBy())));
        List<Row> rows = found.getContent().stream().map(s -> {
            long cashSales = sales.getOrDefault(s.getId(), 0L);
            long cashIn = in.getOrDefault(s.getId(), 0L);
            long cashOut = out.getOrDefault(s.getId(), 0L);
            long expected = s.getStatus() == CashSessionStatus.CLOSED ? s.getExpectedCash()
                    : s.getOpeningAmount() + cashSales + cashIn - cashOut;
            return new Row(s, cashSales, cashIn, cashOut, expected,
                    s.getDifference() == null ? null : CashResult.of(s.getDifference()),
                    names.getOrDefault(s.getOpenedBy(), ""),
                    s.getClosedBy() == null ? null : names.getOrDefault(s.getClosedBy(), ""));
        }).toList();
        return new Result(rows, found.getNumber(), found.getSize(), found.getTotalElements(), found.getTotalPages());
    }

    /** Movimientos no anulados de todos los turnos, el más reciente primero; {@code type} y {@code sessionId} opcionales. */
    @Transactional(readOnly = true)
    public Movements movements(LocalDate from, LocalDate to, CashMovementType type, Long sessionId, int page, int size) {
        Range range = range(from, to, page, size);
        Specification<CashMovement> spec = (root, query, cb) -> cb.and(cb.isNull(root.get("voidedAt")),
                cb.greaterThanOrEqualTo(root.get("createdAt"), range.from()),
                cb.lessThan(root.get("createdAt"), range.to()));
        if (type != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("type"), type));
        }
        if (sessionId != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("cashSessionId"), sessionId));
        }
        Page<CashMovement> found = movements.findAll(spec,
                PageRequest.of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"))));
        Map<Long, String> names = names(found.getContent().stream().map(CashMovement::getUserId));
        List<MovementRow> rows = found.getContent().stream()
                .map(m -> new MovementRow(m, names.getOrDefault(m.getUserId(), ""))).toList();
        return new Movements(rows, found.getNumber(), found.getSize(), found.getTotalElements(), found.getTotalPages());
    }

    private Map<Long, String> names(Stream<Long> ids) {
        List<Long> wanted = ids.filter(Objects::nonNull).distinct().toList();
        Map<Long, String> names = new HashMap<>();
        if (!wanted.isEmpty()) {
            users.findAllById(wanted).forEach((AppUser u) -> names.put(u.getId(), u.getFullName()));
        }
        return names;
    }

    private Range range(LocalDate from, LocalDate to, int page, int size) {
        LocalDate end = to != null ? to : LocalDate.ofInstant(clock.instant(), businessZone);
        LocalDate start = from != null ? from : end.minusDays(DEFAULT_DAYS - 1L);
        if (end.isBefore(start)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "La fecha inicial no puede ser posterior a la final.");
        }
        if (ChronoUnit.DAYS.between(start, end) + 1 > MAX_DAYS) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "El rango admite máximo " + MAX_DAYS + " días.");
        }
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new BusinessException(HttpStatus.BAD_REQUEST,
                    "La página debe ser 0 o más y el tamaño de 1 a " + MAX_PAGE_SIZE + ".");
        }
        return new Range(start.atStartOfDay(businessZone).toInstant(),
                end.plusDays(1).atStartOfDay(businessZone).toInstant());
    }
}
