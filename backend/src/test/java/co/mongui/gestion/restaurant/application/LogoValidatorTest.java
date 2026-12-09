package co.mongui.gestion.restaurant.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.shared.error.BusinessException;

class LogoValidatorTest {

    private static byte[] image(String format, int w, int h) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, format, out);
        return out.toByteArray();
    }

    private static void assertRejected(byte[] data, HttpStatus status, String code) {
        assertThatThrownBy(() -> LogoValidator.validate(data)).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            assertThat(e.getProperties()).containsEntry("code", code);
        });
    }

    @Test
    void acceptsARealPngAndAJpegAndReportsTheDetectedType() throws Exception {
        assertThat(LogoValidator.validate(image("png", 40, 40))).isEqualTo("image/png");
        assertThat(LogoValidator.validate(image("jpg", 40, 40))).isEqualTo("image/jpeg");
    }

    @Test
    void rejectsEmptyContent() {
        assertRejected(new byte[0], HttpStatus.BAD_REQUEST, "LOGO_EMPTY");
        assertRejected(null, HttpStatus.BAD_REQUEST, "LOGO_EMPTY");
    }

    @Test
    void rejectsAnExecutableEvenIfItWouldBeNamedPng() {
        byte[] exe = new byte[2000];
        exe[0] = 'M';
        exe[1] = 'Z';
        assertRejected(exe, HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_INVALID");
    }

    @Test
    void rejectsSvgAndHtmlBecauseTheyCanCarryScripts() {
        assertRejected("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>".getBytes(StandardCharsets.UTF_8),
                HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_INVALID");
        assertRejected("<html><body>x</body></html>".getBytes(StandardCharsets.UTF_8), HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_INVALID");
    }

    @Test
    void rejectsOtherImageFormatsSuchAsGif() throws Exception {
        assertRejected(image("gif", 20, 20), HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_INVALID");
    }

    @Test
    void rejectsAFileWithPngMagicBytesButNoRealImage() {
        byte[] fake = new byte[500];
        byte[] magic = { (byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A };
        System.arraycopy(magic, 0, fake, 0, magic.length);
        assertRejected(fake, HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_INVALID");
    }

    @Test
    void rejectsATruncatedImage() throws Exception {
        byte[] png = image("png", 60, 60);
        assertRejected(Arrays.copyOf(png, png.length / 2), HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_INVALID");
    }

    @Test
    void rejectsMoreThanOneMegabyteBeforeLookingAtTheContent() {
        assertRejected(new byte[LogoValidator.MAX_BYTES + 1], HttpStatus.CONTENT_TOO_LARGE, "LOGO_TOO_LARGE");
    }

    @Test
    void acceptsExactlyOneMegabyteOfValidImageAndRejectsTooManyPixels() throws Exception {
        assertThat(LogoValidator.validate(image("png", LogoValidator.MAX_SIDE, 10))).isEqualTo("image/png");
        assertRejected(image("png", LogoValidator.MAX_SIDE + 1, 10), HttpStatus.UNPROCESSABLE_CONTENT, "LOGO_DIMENSIONS");
    }
}
