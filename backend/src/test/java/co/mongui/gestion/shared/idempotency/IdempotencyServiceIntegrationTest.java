package co.mongui.gestion.shared.idempotency;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.support.IntegrationTest;

/** Idempotencia genérica: misma clave y mismo contenido repite la respuesta; otro contenido da 422; fallo no deja huella. */
class IdempotencyServiceIntegrationTest extends IntegrationTest {

    @Autowired
    private IdempotencyService idempotency;

    @Autowired
    private PlatformTransactionManager transactionManager;

    private IdempotencyService.Outcome run(String key, long userId, Object body, AtomicInteger executions) {
        return idempotency.execute(key, userId, "test.create", "scope-1", body, HttpStatus.CREATED, () -> {
            executions.incrementAndGet();
            return Map.of("id", executions.get());
        });
    }

    @Test
    @DisplayName("La primera llamada ejecuta y guarda; la repetición devuelve la misma respuesta sin ejecutar de nuevo")
    void replayReturnsStoredResponse() {
        AtomicInteger executions = new AtomicInteger();

        IdempotencyService.Outcome first = run("k-1", 1L, Map.of("a", 1), executions);
        IdempotencyService.Outcome second = run("k-1", 1L, Map.of("a", 1), executions);

        assertThat(executions).hasValue(1);
        assertThat(first.replayed()).isFalse();
        assertThat(first.status()).isEqualTo(201);
        assertThat(second.replayed()).isTrue();
        assertThat(second.body()).isEqualTo(first.body());
        assertThat(second.toResponse().getHeaders().getFirst(IdempotencyService.REPLAYED_HEADER)).isEqualTo("true");
    }

    @Test
    @DisplayName("La misma clave con otro contenido → 422 y no se ejecuta")
    void sameKeyDifferentBodyIsRejected() {
        AtomicInteger executions = new AtomicInteger();
        run("k-2", 1L, Map.of("a", 1), executions);

        assertThatThrownBy(() -> run("k-2", 1L, Map.of("a", 2), executions))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
                    assertThat(e.getMessage()).isEqualTo(IdempotencyService.KEY_REUSED);
                });
        assertThat(executions).hasValue(1);
    }

    @Test
    @DisplayName("La clave es por usuario: otro usuario con la misma clave ejecuta por separado")
    void keyIsScopedPerUser() {
        AtomicInteger executions = new AtomicInteger();

        run("k-3", 1L, Map.of("a", 1), executions);
        IdempotencyService.Outcome other = run("k-3", 2L, Map.of("a", 1), executions);

        assertThat(executions).hasValue(2);
        assertThat(other.replayed()).isFalse();
    }

    @Test
    @DisplayName("Si la operación falla, la clave no queda guardada y el reintento se ejecuta normal")
    void failedOperationLeavesNoKey() {
        assertThatThrownBy(() -> idempotency.execute("k-4", 1L, "test.create", "s", Map.of(), HttpStatus.CREATED,
                () -> {
                    throw BusinessException.rule("falla");
                })).isInstanceOf(BusinessException.class);
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM idempotency_key", Long.class)).isZero();

        AtomicInteger executions = new AtomicInteger();
        assertThat(run("k-4", 1L, Map.of(), executions).replayed()).isFalse();
        assertThat(executions).hasValue(1);
    }

    @Test
    @DisplayName("Clave vacía o de más de 80 caracteres → 400")
    void invalidKeyShape() {
        for (String key : new String[] { " ", "k".repeat(81) }) {
            assertThatThrownBy(() -> run(key, 1L, Map.of(), new AtomicInteger()))
                    .isInstanceOfSatisfying(BusinessException.class,
                            e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        }
    }

    private void insertKey(String key, Instant createdAt) {
        jdbcTemplate.update("""
                INSERT INTO idempotency_key (key, user_id, operation, request_hash, status, response_body, created_at)
                VALUES (?, 1, 'test.create', 'h', 201, '{}', ?)
                """, key, Timestamp.from(createdAt));
    }

    private long count() {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM idempotency_key", Long.class);
    }

    @Test
    @DisplayName("La purga borra lo que pasa de 24 h y conserva lo reciente; justo en el límite se conserva")
    void purgeDeletesOnlyOlderThanTheWindow() {
        Instant now = clock.instant();
        insertKey("viejo", now.minus(Duration.ofHours(24)).minusSeconds(60));
        insertKey("limite", now.minus(Duration.ofHours(24)).plusSeconds(60));
        insertKey("reciente", now.minus(Duration.ofHours(1)));

        assertThat(idempotency.purgeExpired()).isEqualTo(1);

        assertThat(jdbcTemplate.queryForList("SELECT key FROM idempotency_key ORDER BY key", String.class))
                .containsExactly("limite", "reciente");
    }

    @Test
    @DisplayName("La purga es repetible: una segunda pasada no borra nada y no falla")
    void purgeIsRepeatable() {
        insertKey("viejo", clock.instant().minus(Duration.ofHours(48)));

        assertThat(idempotency.purgeExpired()).isEqualTo(1);
        assertThat(idempotency.purgeExpired()).isZero();
        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("Después de la ventana la misma clave se ejecuta como solicitud nueva")
    void keyAfterTheWindowRunsAgain() {
        AtomicInteger executions = new AtomicInteger();
        Instant start = clock.instant();
        clock.fixAt(start);
        run("k-9", 1L, Map.of("a", 1), executions);

        clock.fixAt(start.plus(Duration.ofHours(25)));
        idempotency.purgeExpired();
        IdempotencyService.Outcome again = run("k-9", 1L, Map.of("a", 1), executions);

        assertThat(again.replayed()).isFalse();
        assertThat(executions).hasValue(2);
    }

    @Test
    @DisplayName("La purga no espera ni borra una fila que otra transacción está usando; la borra al liberarse")
    void purgeSkipsRowsLockedByAnotherTransaction() throws Exception {
        insertKey("en-uso", clock.instant().minus(Duration.ofHours(48)));
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService other = Executors.newSingleThreadExecutor();
        try {
            Future<?> holder = other.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
                jdbcTemplate.queryForList("SELECT id FROM idempotency_key WHERE key = 'en-uso' FOR UPDATE");
                locked.countDown();
                try {
                    release.await(30, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

            Future<Integer> purge = Executors.newSingleThreadExecutor().submit(idempotency::purgeExpired);
            assertThat(purge.get(10, TimeUnit.SECONDS)).isZero();
            assertThat(count()).isEqualTo(1);

            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
            assertThat(idempotency.purgeExpired()).isEqualTo(1);
            assertThat(count()).isZero();
        } finally {
            release.countDown();
            other.shutdownNow();
        }
    }
}
