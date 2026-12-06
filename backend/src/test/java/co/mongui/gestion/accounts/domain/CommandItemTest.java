package co.mongui.gestion.accounts.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Estados y cancelación de un plato (E5-4 a E5-7) sin base de datos. */
class CommandItemTest {

    private static final Instant NOW = Instant.parse("2026-12-02T18:00:00Z");

    private CommandItem dish() {
        return new CommandItem(1L, 2L, 3L, "Sopa", 4000, 2, "sin sal", true, NOW);
    }

    @Test
    @DisplayName("S3 DP-02 un plato de cocina nace PENDING sin hora de listo; uno de venta directa nace READY con ella")
    void initialState() {
        assertThat(dish().getStatus()).isEqualTo(ItemStatus.PENDING);
        assertThat(dish().getReadyAt()).isNull();
        CommandItem direct = new CommandItem(1L, 2L, 4L, "Jugo", 3000, 1, null, false, NOW);
        assertThat(direct.getStatus()).isEqualTo(ItemStatus.READY);
        assertThat(direct.getReadyAt()).isEqualTo(NOW);
    }

    @Test
    @DisplayName("S3 DP-03 los estados solo avanzan: PENDING → IN_PREPARATION → READY → DELIVERED, con sus horas")
    void statesOnlyAdvance() {
        CommandItem item = dish();
        assertThatThrownBy(() -> item.markReady(NOW)).isInstanceOf(IllegalStateException.class);
        item.startPreparation();
        assertThatThrownBy(item::startPreparation).isInstanceOf(IllegalStateException.class);
        item.markReady(NOW.plusSeconds(60));
        assertThat(item.getReadyAt()).isEqualTo(NOW.plusSeconds(60));
        assertThatThrownBy(item::startPreparation).isInstanceOf(IllegalStateException.class);
        item.markDelivered(NOW.plusSeconds(120));
        assertThat(item.getDeliveredAt()).isEqualTo(NOW.plusSeconds(120));
        assertThat(item.getStatus()).isEqualTo(ItemStatus.DELIVERED);
    }

    @Test
    @DisplayName("S14 cancelar desde PENDING, IN_PREPARATION o READY deja quién y cuándo y el plato deja de cobrarse")
    void cancelFromLiveStates() {
        CommandItem pending = dish();
        assertThat(pending.subtotal()).isEqualTo(8000);
        pending.cancel(NOW.plusSeconds(10), 9L);
        assertThat(pending.getStatus()).isEqualTo(ItemStatus.CANCELLED);
        assertThat(pending.getCancelledAt()).isEqualTo(NOW.plusSeconds(10));
        assertThat(pending.getCancelledBy()).isEqualTo(9L);
        assertThat(pending.subtotal()).isZero();

        CommandItem preparing = dish();
        preparing.startPreparation();
        preparing.cancel(NOW, 9L);
        assertThat(preparing.getStatus()).isEqualTo(ItemStatus.CANCELLED);

        CommandItem ready = dish();
        ready.startPreparation();
        ready.markReady(NOW);
        ready.cancel(NOW, 9L);
        assertThat(ready.getStatus()).isEqualTo(ItemStatus.CANCELLED);
    }

    @Test
    @DisplayName("S15 Q4 un plato DELIVERED o ya CANCELLED no se cancela")
    void cannotCancelDeliveredOrCancelled() {
        CommandItem delivered = dish();
        delivered.startPreparation();
        delivered.markReady(NOW);
        delivered.markDelivered(NOW);
        assertThatThrownBy(() -> delivered.cancel(NOW, 9L)).isInstanceOf(IllegalStateException.class);
        assertThat(delivered.getStatus()).isEqualTo(ItemStatus.DELIVERED);

        CommandItem cancelled = dish();
        cancelled.cancel(NOW, 9L);
        assertThatThrownBy(() -> cancelled.cancel(NOW.plusSeconds(5), 8L)).isInstanceOf(IllegalStateException.class);
        assertThat(cancelled.getCancelledBy()).isEqualTo(9L);
    }
}
