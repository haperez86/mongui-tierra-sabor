package co.mongui.gestion.notifications.application;

import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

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
 */
@Component
public class StreamHub {

    private static final Logger log = LoggerFactory.getLogger(StreamHub.class);
    private static final long RECONNECT_MILLIS = 3000;

    /** Evento del canal. {@code id} solo lo llevan los que se pueden reenviar ({@code Last-Event-ID}). */
    public record Event(Long id, String name, Object data) {
    }

    private final class Subscriber {
        private final long userId;
        private final Role role;
        private final SseEmitter emitter = new SseEmitter(0L);

        Subscriber(long userId, Role role) {
            this.userId = userId;
            this.role = role;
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
    private final Set<Subscriber> subscribers = ConcurrentHashMap.newKeySet();

    public StreamHub(ObjectMapper json) {
        this.json = json;
    }

    /**
     * Abre un canal para el usuario. Se registra antes de reenviar {@code replay}, así no se pierde nada entre ambos
     * pasos; si un evento llega dos veces, el cliente deduplica por {@code notificationId}.
     */
    public SseEmitter subscribe(long userId, Role role, List<Event> replay) {
        Subscriber subscriber = new Subscriber(userId, role);
        subscribers.add(subscriber);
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

    @Scheduled(fixedRate = 20_000)
    void heartbeat() {
        subscribers.forEach(s -> s.send(SseEmitter.event().comment("heartbeat")));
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
