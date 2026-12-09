package co.mongui.gestion.cash.application;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.cash.domain.CashMovementType;
import co.mongui.gestion.cash.domain.CashResult;
import co.mongui.gestion.cash.domain.CashSession;
import co.mongui.gestion.cash.infrastructure.CashMovementRepository;
import co.mongui.gestion.cash.infrastructure.CashSessionRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/**
 * Historial de caja del administrador (Fase 7C): los turnos cerrados abiertos en un rango de días de negocio, del más
 * reciente al más antiguo, paginados. Solo lectura y solo datos guardados: esperado, contado y diferencia son los que
 * quedaron registrados al cerrar; ventas en efectivo, ingresos y egresos se agregan de los pagos y movimientos del turno.
 * Tres consultas agregadas por página, sin una por turno. El detalle con movimientos y conteo es
 * {@link CashService#detailOf(long)}.
 */
@Service
public class CashHistoryService {

    public static final int DEFAULT_DAYS = 30;
    public static final int MAX_DAYS = 366;
    public static final int MAX_PAGE_SIZE = 50;
    public static final int DEFAULT_PAGE_SIZE = 20;

    /** Un turno cerrado del historial. {@code result} sale de la diferencia guardada. */
    public record Row(CashSession session, long cashSales, long cashIn, long cashOut, CashResult result,
            String openedBy, String closedBy) {
    }

    public record Result(List<Row> rows, int page, int size, long totalElements, int totalPages) {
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
     * @param from primer día (inclusivo); nulo = {@value #DEFAULT_DAYS} días hasta {@code to}
     * @param to último día (inclusivo); nulo = hoy
     * @param page página desde 0
     * @param size turnos por página, de 1 a {@value #MAX_PAGE_SIZE}
     */
    @Transactional(readOnly = true)
    public Result search(LocalDate from, LocalDate to, int page, int size) {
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
        Page<CashSession> found = sessions.findClosedOpenedBetween(start.atStartOfDay(businessZone).toInstant(),
                end.plusDays(1).atStartOfDay(businessZone).toInstant(), PageRequest.of(page, size));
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
        List<Long> userIds = found.getContent().stream()
                .flatMap(s -> java.util.stream.Stream.of(s.getOpenedBy(), s.getClosedBy())).filter(java.util.Objects::nonNull)
                .distinct().toList();
        Map<Long, String> names = new HashMap<>();
        users.findAllById(userIds).forEach((AppUser u) -> names.put(u.getId(), u.getFullName()));
        List<Row> rows = found.getContent().stream().map(s -> new Row(s, sales.getOrDefault(s.getId(), 0L),
                in.getOrDefault(s.getId(), 0L), out.getOrDefault(s.getId(), 0L),
                s.getDifference() == null ? null : CashResult.of(s.getDifference()), names.getOrDefault(s.getOpenedBy(), ""),
                s.getClosedBy() == null ? null : names.getOrDefault(s.getClosedBy(), ""))).toList();
        return new Result(rows, found.getNumber(), found.getSize(), found.getTotalElements(), found.getTotalPages());
    }
}
