package co.mongui.gestion.tables.application;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuración de mesas: secreto {@code TABLE_SECRET} (obligatorio, sin valor por defecto) que firma el token del QR,
 * el PIN y el pase de mesa; vigencia del pase (4 h) y límites del PIN (5 intentos, bloqueo de 15 min).
 */
@ConfigurationProperties(prefix = "app.tables")
public record TableProperties(String secret, Duration passTtl, Integer pinMaxFailures, Duration pinLockout) {

    private static final int MIN_SECRET_BYTES = 32;

    public TableProperties {
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "TABLE_SECRET no está configurado o tiene menos de 32 caracteres. Revisa backend/.env.");
        }
        if (passTtl == null) {
            passTtl = Duration.ofHours(4);
        }
        if (pinMaxFailures == null) {
            pinMaxFailures = 5;
        }
        if (pinLockout == null) {
            pinLockout = Duration.ofMinutes(15);
        }
    }
}
