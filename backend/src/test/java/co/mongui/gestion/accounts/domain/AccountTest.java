package co.mongui.gestion.accounts.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Transiciones de estado de la cuenta (E4-3) sin base de datos. */
class AccountTest {

    private Account open() {
        return new Account(1L, 1L, 2L, Instant.parse("2026-12-02T18:00:00Z"));
    }

    @Test
    @DisplayName("S2 una cuenta nueva está OPEN con versión 1 y su responsable es quien la abrió")
    void newAccount() {
        Account account = open();
        assertThat(account.getStatus()).isEqualTo(AccountStatus.OPEN);
        assertThat(account.getVersion()).isEqualTo(1);
        assertThat(account.isResponsible(2L)).isTrue();
        assertThat(account.isResponsible(3L)).isFalse();
    }

    @Test
    @DisplayName("E7 cerrar la cuenta solo se puede desde PAYMENT_REQUESTED: fija closedAt y sube la versión")
    void close() {
        Account account = open();
        assertThatThrownBy(() -> account.close(Instant.parse("2026-12-06T15:00:00Z"))).isInstanceOf(IllegalStateException.class);
        assertThat(account.getClosedAt()).isNull();
        account.requestClose();
        account.close(Instant.parse("2026-12-06T15:00:00Z"));
        assertThat(account.getStatus()).isEqualTo(AccountStatus.CLOSED);
        assertThat(account.getClosedAt()).isEqualTo(Instant.parse("2026-12-06T15:00:00Z"));
        assertThat(account.getVersion()).isEqualTo(3);
        assertThatThrownBy(() -> account.close(Instant.now())).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(account::reopen).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("S3 registrar una comanda sube la versión y solo una cuenta OPEN la admite")
    void registerCommand() {
        Account account = open();
        account.registerCommand();
        assertThat(account.getVersion()).isEqualTo(2);
        account.requestClose();
        assertThatThrownBy(account::registerCommand).isInstanceOf(IllegalStateException.class);
        assertThat(account.getVersion()).isEqualTo(3);
    }

    @Test
    @DisplayName("S15 Q1 una cancelación sube la versión y solo una cuenta OPEN la admite")
    void registerCancellation() {
        Account account = open();
        account.registerCancellation();
        assertThat(account.getVersion()).isEqualTo(2);
        account.requestClose();
        assertThatThrownBy(account::registerCancellation).isInstanceOf(IllegalStateException.class);
        assertThat(account.getVersion()).isEqualTo(3);
    }

    @Test
    @DisplayName("S2 solicitar el cierre pasa a PAYMENT_REQUESTED y sube la versión")
    void requestClose() {
        Account account = open();
        account.requestClose();
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
    }

    @Test
    @DisplayName("S2 reabrir vuelve a OPEN y sube la versión otra vez")
    void reopen() {
        Account account = open();
        account.requestClose();
        account.reopen();
        assertThat(account.getStatus()).isEqualTo(AccountStatus.OPEN);
        assertThat(account.getVersion()).isEqualTo(3);
    }

    @Test
    @DisplayName("S2 no se pide el cierre dos veces ni se reabre una cuenta abierta; el estado y la versión no cambian")
    void invalidTransitions() {
        Account account = open();
        assertThatThrownBy(account::reopen).isInstanceOf(IllegalStateException.class);
        account.requestClose();
        assertThatThrownBy(account::requestClose).isInstanceOf(IllegalStateException.class);
        assertThat(account.getStatus()).isEqualTo(AccountStatus.PAYMENT_REQUESTED);
        assertThat(account.getVersion()).isEqualTo(2);
    }

    @Test
    @DisplayName("liberar una cuenta OPEN o PAYMENT_REQUESTED la deja CANCELLED con closed_at y sube la versión")
    void release() {
        Instant now = Instant.parse("2026-12-02T20:00:00Z");
        Account open = open();
        open.release(now);
        assertThat(open.getStatus()).isEqualTo(AccountStatus.CANCELLED);
        assertThat(open.getClosedAt()).isEqualTo(now);
        assertThat(open.getVersion()).isEqualTo(2);
        assertThat(open.isLive()).isFalse();

        Account requested = open();
        requested.requestClose();
        requested.release(now);
        assertThat(requested.getStatus()).isEqualTo(AccountStatus.CANCELLED);
        assertThat(requested.getVersion()).isEqualTo(3);
    }

    @Test
    @DisplayName("una cuenta cobrada o ya cancelada no se libera")
    void terminalAccountsAreNotReleased() {
        Instant now = Instant.parse("2026-12-02T20:00:00Z");
        Account closed = open();
        closed.requestClose();
        closed.close(now);
        assertThatThrownBy(() -> closed.release(now)).isInstanceOf(IllegalStateException.class);
        Account cancelled = open();
        cancelled.release(now);
        assertThatThrownBy(() -> cancelled.release(now)).isInstanceOf(IllegalStateException.class);
        assertThat(cancelled.getVersion()).isEqualTo(2);
    }
}
