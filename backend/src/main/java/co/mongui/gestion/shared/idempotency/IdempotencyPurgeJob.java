package co.mongui.gestion.shared.idempotency;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Purga periódica de claves de idempotencia vencidas (ver {@link IdempotencyService#purgeExpired()}). Un fallo se
 * registra y la tarea sigue: la siguiente pasada recoge lo pendiente. Intervalo y primer retraso configurables con
 * {@code app.idempotency.purge-interval} y {@code app.idempotency.purge-initial-delay} (ISO-8601).
 */
@Component
class IdempotencyPurgeJob {

    private static final Logger log = LoggerFactory.getLogger(IdempotencyPurgeJob.class);

    private final IdempotencyService idempotency;

    IdempotencyPurgeJob(IdempotencyService idempotency) {
        this.idempotency = idempotency;
    }

    @Scheduled(initialDelayString = "${app.idempotency.purge-initial-delay:PT5M}",
            fixedDelayString = "${app.idempotency.purge-interval:PT1H}")
    void purge() {
        try {
            int deleted = idempotency.purgeExpired();
            if (deleted > 0) {
                log.info("Purga de idempotencia: {} claves con más de {} h", deleted,
                        IdempotencyService.RETENTION_HOURS);
            }
        } catch (RuntimeException e) {
            log.warn("No se pudo purgar la idempotencia; se reintenta en la siguiente pasada", e);
        }
    }
}
