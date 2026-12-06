package co.mongui.gestion.tables.application;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Formato del contenido del QR: {@code MONGUI:MESA:<n>:<token>}. */
class QrFormatTest {

    private static final String TOKEN = "AbCdEfGhIjKlMnOpQrStUv";

    @Test
    @DisplayName("S5 el contenido se arma como MONGUI:MESA:<n>:<token> y se lee de vuelta")
    void roundTrip() {
        String content = QrFormat.content(12, TOKEN);

        assertThat(content).isEqualTo("MONGUI:MESA:12:" + TOKEN);
        assertThat(QrFormat.parse(content)).hasValueSatisfying(parsed -> {
            assertThat(parsed.number()).isEqualTo(12);
            assertThat(parsed.token()).isEqualTo(TOKEN);
        });
        assertThat(QrFormat.parse("  " + content + "\n")).isPresent();
    }

    @Test
    @DisplayName("S5 lo que no tiene exactamente el formato no se lee: prefijo, número, token y espacios")
    void rejectsOtherFormats() {
        for (String bad : new String[] {
                null, "", "MONGUI:MESA:", "MONGUI:MESA:1", "MONGUI:MESA:1:", "MONGUI:MESA:0:" + TOKEN,
                "MONGUI:MESA:-1:" + TOKEN, "MONGUI:MESA:1a:" + TOKEN, "MONGUI:MESA:1:" + TOKEN + "x",
                "MONGUI:MESA:1:" + TOKEN.substring(1), "mongui:mesa:1:" + TOKEN, "LACAVA:MESA:1:" + TOKEN,
                "MONGUI:MESA:1:" + TOKEN + ":extra", "https://x.test/m/" + TOKEN,
                "MONGUI:MESA:1234567890:" + TOKEN, "MONGUI:MESA:1:AbCdEfGhIjKlMnOpQrSt+/" }) {
            assertThat(QrFormat.parse(bad)).as("formato inválido: %s", bad).isEmpty();
        }
    }
}
