package co.mongui.gestion.shared.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Habilita las tareas {@code @Scheduled} (hoy, la purga de claves de idempotencia). */
@Configuration
@EnableScheduling
class SchedulingConfig {
}
