package co.mongui.gestion.notifications.application;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter.SseEventBuilder;

import co.mongui.gestion.users.domain.Role;
import jakarta.annotation.PreDestroy;
import tools.jackson.databind.ObjectMapper;

/**
 * Canal SSE en memoria de una sola instancia: transporte, no fuente de verdad (docs/06 §7.3). Quien pierde la
 * conexión se pone al día con {@code GET /notifications} y {@code GET /waiter/ready-items}. Lleva un latido cada 20 s
 * (comentario {@code : heartbeat}) para detectar conexiones muertas y evitar cortes de proxies.
 *
 * <p>La sesión se valida una sola vez, al abrir el canal; por eso el canal tiene tres límites: se cierra al vencer el
 * JWT con el que se abrió (se comprueba en cada latido, así que sobrevive como mucho unos 20 s al vencimiento), cada
 * usuario tiene como máximo {@value #MAX_STREAMS_PER_USER} canales abiertos (al abrir otro se cierra el más antiguo) y
 * {@link #disconnect(long)} cierra todos los de un usuario (al desactivarlo).
 */
@Component
public class StreamHub {

    private static final Logger log = LoggerFactory.getLogger(StreamHub.class);
    private static final long RECONNECT_MILLIS = 3000;
    static final int MAX_STREAMS_PER_USER = 5;

    /** Evento del canal. {@code id} solo lo llevan los que se pueden reenviar ({@code Last-Event-ID}). */
    public record Event(Long id, String name, Object data) {
    }

    private final class Subscriber {
        private final long userId;
        private final Role role;
        private final Instant expiresAt;
        private final long order = openedCount.incrementAndGet();
        private final SseEmitter emitter = new SseEmitter(0L);

        Subscriber(long userId, Role role, Instant expiresAt) {
            this.userId = userId;
            this.role = role;
            this.expiresAt = expiresAt;
        }

        /** Un solo hilo escribe a la vez en un emisor; si falla, la conexión se da por muerta y se retira. */
        synchronized boolean send(SseEventBuilder event) {
            try {
                emitter.send(event);
                return true;
            } catch (IOException | RuntimeException e) {
                subscribers.remove(this);
                emitter.completeWithError(e);
                return false;
            }
        }
    }

    private final ObjectMapper json;
    private final Clock clock;
    private final Set<Subscriber> subscribers = ConcurrentHashMap.newKeySet();
    private final AtomicLong openedCount = new AtomicLong();
    private final Object openLock = new Object();

    public StreamHub(ObjectMapper json, Clock clock) {
        this.json = json;
        this.clock = clock;
    }

    /**
     * Abre un canal para el usuario. Se registra antes de reenviar {@code replay}, así no se pierde nada entre ambos
     * pasos; si un evento llega dos veces, el cliente deduplica por {@code notificationId}.
     *
     * @param expiresAt vencimiento del JWT con el que se abre: el canal se cierra al llegar a él ({@code null}: sin límite)
     */
    public SseEmitter subscribe(long userId, Role role, Instant expiresAt, List<Event> replay) {
        Subscriber subscriber = new Subscriber(userId, role, expiresAt == null ? Instant.MAX : expiresAt);
        synchronized (openLock) {
            List<Subscriber> own = subscribers.stream().filter(s -> s.userId == userId)
                    .sorted(Comparator.comparingLong(s -> s.order)).toList();
            own.stream().limit(Math.max(0, own.size() - (MAX_STREAMS_PER_USER - 1))).forEach(this::close);
            subscribers.add(subscriber);
        }
        subscriber.emitter.onCompletion(() -> subscribers.remove(subscriber));
        subscriber.emitter.onTimeout(() -> subscribers.remove(subscriber));
        subscriber.emitter.onError(e -> subscribers.remove(subscriber));
        if (subscriber.send(SseEmitter.event().reconnectTime(RECONNECT_MILLIS))) {
            replay.forEach(e -> subscriber.send(build(e)));
        }
        return subscriber.emitter;
    }

    /** Entrega un evento a todas las conexiones de un usuario. */
    public void toUser(long userId, Event event) {
        SseEventBuilder built = build(event);
        subscribers.stream().filter(s -> s.userId == userId).forEach(s -> s.send(built));
    }

    /** Entrega un evento a todas las conexiones de los usuarios con alguno de esos roles. */
    public void toRoles(Set<Role> roles, Event event) {
        SseEventBuilder built = build(event);
        subscribers.stream().filter(s -> roles.contains(s.role)).forEach(s -> s.send(built));
    }

    /** Cierra todos los canales de un usuario (se desactivó: no debe seguir recibiendo eventos). */
    public void disconnect(long userId) {
        subscribers.stream().filter(s -> s.userId == userId).forEach(this::close);
    }

    @Scheduled(fixedRate = 20_000)
    void heartbeat() {
        Instant now = clock.instant();
        for (Subscriber s : subscribers) {
            if (!now.isBefore(s.expiresAt)) {
                close(s);
            } else {
                s.send(SseEmitter.event().comment("heartbeat"));
            }
        }
    }

    private void close(Subscriber subscriber) {
        subscribers.remove(subscriber);
        try {
            subscriber.emitter.complete();
        } catch (RuntimeException e) {
            log.debug("Conexión SSE ya cerrada", e);
        }
    }

    public int subscriberCount() {
        return subscribers.size();
    }

    /** Cierra todas las conexiones (al apagar la aplicación y entre pruebas). */
    @PreDestroy
    public void closeAll() {
        for (Subscriber s : subscribers) {
            subscribers.remove(s);
            try {
                s.emitter.complete();
            } catch (RuntimeException e) {
                log.debug("Conexión SSE ya cerrada", e);
            }
        }
    }

    private SseEventBuilder build(Event event) {
        SseEventBuilder builder = SseEmitter.event().name(event.name()).data(json.writeValueAsString(event.data()));
        return event.id() == null ? builder : builder.id(String.valueOf(event.id()));
    }
}
