package co.mongui.gestion.restaurant.application;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Iterator;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

import org.springframework.http.HttpStatus;

import co.mongui.gestion.shared.error.BusinessException;

/**
 * Validates the logo by its CONTENT, never by the file name or the declared type: size, magic bytes (PNG or JPEG only;
 * SVG is refused because it can carry scripts), dimensions read from the header (decompression-bomb guard) and a full
 * decode. The detected type is the one stored and served.
 */
public final class LogoValidator {

    public static final int MAX_BYTES = 1024 * 1024;
    public static final int MAX_SIDE = 2000;

    public static final String FORMAT_MESSAGE = "El logo debe ser una imagen PNG o JPEG válida.";

    private LogoValidator() {
    }

    /** @return the detected content type ({@code image/png} or {@code image/jpeg}) */
    public static String validate(byte[] data) {
        if (data == null || data.length == 0) {
            throw BusinessException.coded(HttpStatus.BAD_REQUEST, "LOGO_EMPTY", "Selecciona una imagen para el logo.");
        }
        if (data.length > MAX_BYTES) {
            throw tooLarge();
        }
        String type = detect(data);
        if (type == null) {
            throw invalid();
        }
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw invalid();
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                if (reader.getWidth(0) > MAX_SIDE || reader.getHeight(0) > MAX_SIDE) {
                    throw BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_DIMENSIONS",
                            "El logo admite máximo " + MAX_SIDE + " × " + MAX_SIDE + " píxeles.");
                }
                if (reader.read(0) == null) {
                    throw invalid();
                }
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            if (e instanceof BusinessException be) {
                throw be;
            }
            throw invalid();
        }
        return type;
    }

    static String detect(byte[] d) {
        if (d.length >= 8 && (d[0] & 0xFF) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G' && d[4] == 0x0D
                && d[5] == 0x0A && d[6] == 0x1A && d[7] == 0x0A) {
            return "image/png";
        }
        if (d.length >= 3 && (d[0] & 0xFF) == 0xFF && (d[1] & 0xFF) == 0xD8 && (d[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        return null;
    }

    public static BusinessException tooLarge() {
        return BusinessException.coded(HttpStatus.CONTENT_TOO_LARGE, "LOGO_TOO_LARGE", "El logo no puede superar 1 MB.");
    }

    private static BusinessException invalid() {
        return BusinessException.coded(HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_INVALID", FORMAT_MESSAGE);
    }
}
