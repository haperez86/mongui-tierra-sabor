package co.mongui.gestion.notifications.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import co.mongui.gestion.users.domain.Role;
import tools.jackson.databind.json.JsonMapper;

/** M1 (U4): el canal no sobrevive al JWT con el que se abrió, tiene tope por usuario y se cierra al desactivar. */
class StreamHubTest {

    private static final Instant START = Instant.parse("2026-12-05T10:00:00Z");

    private Instant now;
    private StreamHub hub;

    @BeforeEach
    void setUp() {
        now = START;
        Clock clock = new Clock() {
            @Override
            public ZoneId getZone() {
                return ZoneOffset.UTC;
            }

            @Override
            public Clock withZone(ZoneId zone) {
                return this;
            }

            @Override
            public Instant instant() {
                return now;
            }
        };
        hub = new StreamHub(JsonMapper.builder().build(), clock);
    }

    @Test
    @DisplayName("M1 el canal se cierra en el primer latido posterior al vencimiento del JWT; los vigentes siguen")
    void closesAtTokenExpiry() {
        hub.subscribe(1, Role.WAITER, START.plus(Duration.ofMinutes(10)), List.of());
        hub.subscribe(2, Role.WAITER, START.plus(Duration.ofHours(10)), List.of());
        hub.heartbeat();
        assertThat(hub.subscriberCount()).isEqualTo(2);

        now = START.plus(Duration.ofMinutes(10));
        hub.heartbeat();
        assertThat(hub.subscriberCount()).isEqualTo(1);
        hub.disconnect(1);
        assertThat(hub.subscriberCount()).isEqualTo(1);
        hub.disconnect(2);
        assertThat(hub.subscriberCount()).isZero();
    }

    @Test
    @DisplayName("M1 un JWT sin vencimiento declarado no cierra el canal por tiempo")
    void noExpiryMeansNoTimeLimit() {
        hub.subscribe(1, Role.KITCHEN, null, List.of());
        now = START.plus(Duration.ofDays(365));
        hub.heartbeat();
        assertThat(hub.subscriberCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("M1 cada usuario tiene como máximo 5 canales: al abrir otro se cierra el más antiguo, sin afectar a otros usuarios")
    void capsStreamsPerUserClosingTheOldest() {
        hub.subscribe(9, Role.WAITER, null, List.of());
        for (int i = 0; i < StreamHub.MAX_STREAMS_PER_USER + 3; i++) {
            hub.subscribe(1, Role.WAITER, null, List.of());
        }
        assertThat(hub.subscriberCount()).isEqualTo(StreamHub.MAX_STREAMS_PER_USER + 1);
        hub.disconnect(9);
        assertThat(hub.subscriberCount()).isEqualTo(StreamHub.MAX_STREAMS_PER_USER);
    }

    @Test
    @DisplayName("M1 disconnect cierra todos los canales de ese usuario y deja los demás")
    void disconnectClosesOnlyThatUser() {
        hub.subscribe(1, Role.WAITER, null, List.of());
        hub.subscribe(1, Role.WAITER, null, List.of());
        hub.subscribe(2, Role.WAITER, null, List.of());
        hub.disconnect(1);
        assertThat(hub.subscriberCount()).isEqualTo(1);
        hub.disconnect(1);
        assertThat(hub.subscriberCount()).isEqualTo(1);
    }

    /** Lo que el canal escribió a una conexión (aún sin cliente HTTP, el emisor lo guarda): texto de cada evento. */
    private static String received(org.springframework.web.servlet.mvc.method.annotation.SseEmitter emitter) {
        @SuppressWarnings("unchecked")
        var sent = (java.util.Collection<org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter.DataWithMediaType>)
                org.springframework.test.util.ReflectionTestUtils.getField(emitter, "earlySendAttempts");
        var text = new StringBuilder();
        sent.forEach(d -> text.append(d.getData()));
        return text.toString();
    }

    @Test
    @DisplayName("P3 un evento por rol llega solo a los usuarios de esos roles; uno por usuario llega solo a ese usuario")
    void deliversByRoleAndByUserOnly() {
        var kitchen = hub.subscribe(1, Role.KITCHEN, null, List.of());
        var admin = hub.subscribe(2, Role.ADMIN, null, List.of());
        var cashier = hub.subscribe(3, Role.CASHIER, null, List.of());
        var laura = hub.subscribe(4, Role.WAITER, null, List.of());
        var pedro = hub.subscribe(5, Role.WAITER, null, List.of());

        hub.toRoles(java.util.Set.of(Role.KITCHEN, Role.ADMIN), new StreamHub.Event(null, "kds.item.updated", java.util.Map.of("itemId", 21)));
        hub.toUser(4, new StreamHub.Event(null, "kds.item.cancelled", java.util.Map.of("itemId", 21)));

        assertThat(received(kitchen)).contains("kds.item.updated").doesNotContain("kds.item.cancelled");
        assertThat(received(admin)).contains("kds.item.updated").doesNotContain("kds.item.cancelled");
        assertThat(received(cashier)).doesNotContain("kds.");
        assertThat(received(laura)).contains("kds.item.cancelled").doesNotContain("kds.item.updated");
        assertThat(received(pedro)).doesNotContain("kds.");
    }

    @Test
    @DisplayName("P3 un usuario desconectado no recibe lo que se publica después")
    void aDisconnectedUserReceivesNothingMore() {
        var laura = hub.subscribe(4, Role.WAITER, null, List.of());
        hub.disconnect(4);

        hub.toUser(4, new StreamHub.Event(null, "item.ready", java.util.Map.of("itemId", 21)));

        assertThat(received(laura)).doesNotContain("item.ready");
    }
}
