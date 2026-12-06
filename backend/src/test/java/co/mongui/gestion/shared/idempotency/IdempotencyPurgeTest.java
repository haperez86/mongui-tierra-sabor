package co.mongui.gestion.shared.idempotency;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import tools.jackson.databind.ObjectMapper;

/** Purga de claves de idempotencia sin base de datos: ventana, lotes y tope por ejecución. */
class IdempotencyPurgeTest {

    private static final Instant NOW = Instant.parse("2026-12-03T15:00:00Z");

    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final IdempotencyService service = new IdempotencyService(jdbc, new ObjectMapper(),
            Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    @DisplayName("La ventana de idempotencia es de 24 horas")
    void windowIsTwentyFourHours() {
        assertThat(IdempotencyService.RETENTION).isEqualTo(Duration.ofHours(24));
    }

    @Test
    @DisplayName("Borra solo lo más antiguo que la ventana: el corte es ahora menos 24 horas, estricto")
    void cutsOffAtNowMinusRetention() {
        when(jdbc.update(anyString(), any(Timestamp.class), anyInt())).thenReturn(3);

        int deleted = service.purgeExpired();

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Timestamp> cutoff = ArgumentCaptor.forClass(Timestamp.class);
        verify(jdbc).update(sql.capture(), cutoff.capture(), eq(IdempotencyService.PURGE_BATCH));
        assertThat(deleted).isEqualTo(3);
        assertThat(cutoff.getValue().toInstant()).isEqualTo(NOW.minus(Duration.ofHours(24)));
        assertThat(sql.getValue()).contains("created_at < ?");
        assertThat(sql.getValue()).doesNotContain("<=");
    }

    @Test
    @DisplayName("No bloquea a quien está usando una fila: salta las filas bloqueadas y borra por lotes")
    void skipsLockedRowsAndDeletesInBatches() {
        when(jdbc.update(anyString(), any(Timestamp.class), anyInt())).thenReturn(0);

        service.purgeExpired();

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(sql.capture(), any(Timestamp.class), anyInt());
        assertThat(sql.getValue()).contains("FOR UPDATE SKIP LOCKED").contains("LIMIT ?");
    }

    @Test
    @DisplayName("Repite lotes mientras vengan llenos y se detiene en el primero incompleto")
    void keepsGoingWhileBatchesAreFull() {
        when(jdbc.update(anyString(), any(Timestamp.class), anyInt()))
                .thenReturn(IdempotencyService.PURGE_BATCH, IdempotencyService.PURGE_BATCH, 7);

        int deleted = service.purgeExpired();

        assertThat(deleted).isEqualTo(IdempotencyService.PURGE_BATCH * 2 + 7);
        verify(jdbc, times(3)).update(anyString(), any(Timestamp.class), anyInt());
    }

    @Test
    @DisplayName("Una ejecución tiene tope de lotes: no se queda en bucle aunque siempre vengan llenos")
    void capsBatchesPerRun() {
        when(jdbc.update(anyString(), any(Timestamp.class), anyInt())).thenReturn(IdempotencyService.PURGE_BATCH);

        int deleted = service.purgeExpired();

        assertThat(deleted).isEqualTo(IdempotencyService.PURGE_BATCH * IdempotencyService.PURGE_MAX_BATCHES);
        verify(jdbc, times(IdempotencyService.PURGE_MAX_BATCHES)).update(anyString(), any(Timestamp.class), anyInt());
    }

    @Test
    @DisplayName("El job programado delega en el servicio y no propaga excepciones")
    void jobDelegatesAndSwallowsFailures() {
        IdempotencyService mocked = mock(IdempotencyService.class);
        when(mocked.purgeExpired()).thenReturn(5).thenThrow(new IllegalStateException("db caída"));
        IdempotencyPurgeJob job = new IdempotencyPurgeJob(mocked);

        job.purge();
        job.purge();

        verify(mocked, times(2)).purgeExpired();
    }
}
