package co.mongui.gestion.tables.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.support.MutableTestClock;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/** Pase de mesa: formato, firma, vigencia de 4 horas y validación, sin base de datos. */
class TablePassServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-03T15:00:00Z");
    private static final long WAITER = 3L;

    private final DiningTableRepository repository = mock(DiningTableRepository.class);
    private final MutableTestClock clock = new MutableTestClock();
    private final TableProperties properties = new TableProperties(TableSecretsTest.SECRET, null, null, null);
    private TablePassService service;
    private DiningTable table;

    @BeforeEach
    void setUp() {
        clock.fixAt(NOW);
        service = new TablePassService(new TableSecrets(properties), properties, repository, clock);
        table = mock(DiningTable.class);
        when(table.isActive()).thenReturn(true);
        when(repository.findById(5L)).thenReturn(Optional.of(table));
    }

    private static void assertCode(Throwable error, HttpStatus status, String code) {
        assertThat(error).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            assertThat(e.getProperties()).containsEntry("code", code);
        });
    }

    @Test
    @DisplayName("S8 formato MP1.<mesa>.<mesero>.<expira>.<firma> con vigencia de 4 horas desde la emisión")
    void format() {
        TablePassService.Pass pass = service.issue(5, WAITER);

        long expires = NOW.plus(Duration.ofHours(4)).getEpochSecond();
        assertThat(pass.expiresAt()).isEqualTo(NOW.plus(Duration.ofHours(4)));
        assertThat(pass.token()).startsWith("MP1.5." + WAITER + "." + expires + ".");
        assertThat(pass.token().split("\\.")).hasSize(5);
        assertThat(pass.token().split("\\.")[4]).matches("[A-Za-z0-9_-]{43}");
    }

    @Test
    @DisplayName("S8 un pase vigente, del mesero que lo obtuvo y de una mesa activa, se valida y da la mesa")
    void validPass() {
        String token = service.issue(5, WAITER).token();

        assertThat(service.verify(token, WAITER)).isEqualTo(5L);
        clock.fixAt(NOW.plus(Duration.ofHours(4)).minusSeconds(1));
        assertThat(service.verify(token, WAITER)).isEqualTo(5L);
    }

    @Test
    @DisplayName("S8 pase expirado: a las 4 horas exactas y después → 422 PASS_EXPIRED")
    void expiredPass() {
        String token = service.issue(5, WAITER).token();

        clock.fixAt(NOW.plus(Duration.ofHours(4)));
        assertThatThrownBy(() -> service.verify(token, WAITER))
                .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_EXPIRED"));
        clock.fixAt(NOW.plus(Duration.ofDays(2)));
        assertThatThrownBy(() -> service.verify(token, WAITER))
                .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_EXPIRED"));
    }

    @Test
    @DisplayName("S8 firma inválida: cambiar mesa, mesero, vencimiento o la firma → 422 PASS_INVALID")
    void invalidSignature() {
        String[] parts = service.issue(5, WAITER).token().split("\\.");
        String signature = parts[4];
        String flipped = (signature.charAt(0) == 'A' ? "B" : "A") + signature.substring(1);

        String[] tampered = {
                "MP1.6." + parts[2] + "." + parts[3] + "." + signature,
                "MP1." + parts[1] + ".4." + parts[3] + "." + signature,
                "MP1." + parts[1] + "." + parts[2] + "." + (Long.parseLong(parts[3]) + 86_400) + "." + signature,
                "MP1." + parts[1] + "." + parts[2] + "." + parts[3] + "." + flipped,
                "MP1." + parts[1] + "." + parts[2] + "." + parts[3] + ".",
        };
        for (String token : tampered) {
            assertThatThrownBy(() -> service.verify(token, WAITER)).as(token)
                    .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_INVALID"));
        }
    }

    @Test
    @DisplayName("S8 firmado con otro secreto (otra instalación) → PASS_INVALID")
    void otherSecret() {
        TableProperties otherProps = new TableProperties("another-secret-for-mongui-tables-9876543210", null, null,
                null);
        TablePassService other = new TablePassService(new TableSecrets(otherProps), otherProps, repository, clock);

        assertThatThrownBy(() -> service.verify(other.issue(5, WAITER).token(), WAITER))
                .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_INVALID"));
    }

    @Test
    @DisplayName("S8 el pase está ligado a su mesero: otro usuario no puede usarlo")
    void boundToWaiter() {
        String token = service.issue(5, WAITER).token();

        assertThatThrownBy(() -> service.verify(token, WAITER + 1))
                .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_INVALID"));
    }

    @Test
    @DisplayName("S8 formato roto: nulo, vacío, versión distinta, partes de más o de menos, números no numéricos")
    void malformed() {
        String valid = service.issue(5, WAITER).token();
        for (String bad : new String[] {
                null, "", "MP1", "MP2" + valid.substring(3), valid + ".extra", "MP1.a.b.c.d", "MP1.5.3.999",
                valid.replace("MP1.5.", "MP1.x.") }) {
            assertThatThrownBy(() -> service.verify(bad, WAITER)).as(String.valueOf(bad))
                    .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_INVALID"));
        }
    }

    @Test
    @DisplayName("S8 mesa desactivada → 409 TABLE_INACTIVE aunque el pase siga vigente")
    void deactivatedTable() {
        String token = service.issue(5, WAITER).token();
        when(table.isActive()).thenReturn(false);

        assertThatThrownBy(() -> service.verify(token, WAITER))
                .satisfies(e -> assertCode(e, HttpStatus.CONFLICT, "TABLE_INACTIVE"));
    }

    @Test
    @DisplayName("S8 el vencimiento se evalúa antes que el estado de la mesa; la firma, antes que todo")
    void checkOrder() {
        String token = service.issue(5, WAITER).token();
        when(table.isActive()).thenReturn(false);
        clock.fixAt(NOW.plus(Duration.ofHours(5)));

        assertThatThrownBy(() -> service.verify(token, WAITER))
                .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_EXPIRED"));
        char last = token.charAt(token.length() - 1);
        String forged = token.substring(0, token.length() - 1) + (last == 'x' ? 'y' : 'x');
        assertThatThrownBy(() -> service.verify(forged, WAITER))
                .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_INVALID"));
    }

    @Test
    @DisplayName("S8 una mesa que ya no existe con un pase bien firmado → PASS_INVALID")
    void missingTable() {
        String token = service.issue(99, WAITER).token();
        when(repository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.verify(token, WAITER))
                .satisfies(e -> assertCode(e, HttpStatus.UNPROCESSABLE_CONTENT, "PASS_INVALID"));
    }
}
