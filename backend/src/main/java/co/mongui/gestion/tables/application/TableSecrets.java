package co.mongui.gestion.tables.application;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.stereotype.Component;

/**
 * Deriva con HMAC-SHA256 del secreto del servidor el token del QR, el PIN y la firma del pase de mesa. Cada uso lleva
 * su propio prefijo, así un valor de un uso nunca sirve para otro. Nada de esto se guarda en la base de datos.
 */
@Component
public class TableSecrets {

    /** El token del QR usa 16 bytes (128 bits) de la salida del HMAC, en base64url sin relleno (22 caracteres). */
    private static final int QR_TOKEN_BYTES = 16;

    private final SecretKeySpec key;

    public TableSecrets(TableProperties properties) {
        this.key = new SecretKeySpec(properties.secret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    /** Token del QR de la mesa en esa versión: cambia al subir {@code qrVersion}. */
    public String qrToken(long tableId, int qrVersion) {
        byte[] mac = hmac("mongui:qr:" + tableId + ":" + qrVersion);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(Arrays.copyOf(mac, QR_TOKEN_BYTES));
    }

    /** PIN de 4 dígitos (1000 a 9999) de la mesa en esa versión: cambia al subir {@code pinVersion}. */
    public String pin(long tableId, int pinVersion) {
        byte[] mac = hmac("mongui:pin:" + tableId + ":" + pinVersion);
        long value = ((mac[0] & 0xFFL) << 24) | ((mac[1] & 0xFFL) << 16) | ((mac[2] & 0xFFL) << 8) | (mac[3] & 0xFFL);
        return String.valueOf(1000 + value % 9000);
    }

    /** Firma (base64url sin relleno) de la carga de un pase de mesa. */
    public String signPass(String payload) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(hmac("mongui:pass:" + payload));
    }

    /** Comparación en tiempo constante. */
    public static boolean matches(String expected, String actual) {
        if (expected == null || actual == null) {
            return false;
        }
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8));
    }

    private byte[] hmac(String message) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(message.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 no disponible", e);
        }
    }
}
