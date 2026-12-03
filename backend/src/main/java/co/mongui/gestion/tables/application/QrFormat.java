package co.mongui.gestion.tables.application;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Formato del contenido del QR de una mesa: {@code MONGUI:MESA:<número>:<token>}. */
public final class QrFormat {

    public static final String PREFIX = "MONGUI:MESA:";

    private static final Pattern CONTENT = Pattern.compile("^MONGUI:MESA:([1-9][0-9]{0,8}):([A-Za-z0-9_-]{22})$");

    private QrFormat() {
    }

    /** Número y token leídos de un QR. */
    public record Parsed(int number, String token) {
    }

    public static String content(int number, String token) {
        return PREFIX + number + ":" + token;
    }

    /** Lee el contenido de un QR; vacío si no tiene exactamente el formato. */
    public static Optional<Parsed> parse(String content) {
        if (content == null) {
            return Optional.empty();
        }
        Matcher matcher = CONTENT.matcher(content.trim());
        if (!matcher.matches()) {
            return Optional.empty();
        }
        return Optional.of(new Parsed(Integer.parseInt(matcher.group(1)), matcher.group(2)));
    }
}
