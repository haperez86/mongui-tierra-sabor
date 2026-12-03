package co.mongui.gestion.shared.idempotency;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.support.IntegrationTest;

/** Idempotencia genérica: misma clave y mismo contenido repite la respuesta; otro contenido da 422; fallo no deja huella. */
class IdempotencyServiceIntegrationTest extends IntegrationTest {

    @Autowired
    private IdempotencyService idempotency;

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
}
