package co.mongui.gestion.tables.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.tables.application.TableOccupancy.Responsible;
import co.mongui.gestion.tables.domain.DiningTable;
import co.mongui.gestion.tables.infrastructure.DiningTableRepository;

/** Activar y desactivar mesas: la protección de H-08 y la versión del QR de H-09, sin base de datos. */
class TableServiceTest {

    private static final long ID = 7L;

    private final DiningTableRepository tables = mock(DiningTableRepository.class);
    private final TableOccupancy occupancy = mock(TableOccupancy.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-08T12:00:00Z"), ZoneOffset.UTC);
    private final TableSecrets secrets = new TableSecrets(
            new TableProperties("unit-test-secret-for-mongui-tables-0123456789", null, null, null));
    private TableService service;
    private DiningTable table;

    @BeforeEach
    void setUp() {
        service = new TableService(tables, secrets, occupancy, clock);
        table = new DiningTable(4, 4, clock.instant());
        ReflectionTestUtils.setField(table, "id", ID);
        when(tables.lockById(ID)).thenReturn(Optional.of(table));
        when(tables.saveAndFlush(table)).thenReturn(table);
    }

    @Test
    @DisplayName("H-08 una mesa con cuenta no cerrada no se desactiva: 409 y ni el estado ni el QR cambian")
    void occupiedTableIsNotDeactivated() {
        when(occupancy.occupiedTables()).thenReturn(Map.of(ID, new TableOccupancy.Occupation(new Responsible(3L, "Laura Gómez"),
                new TableOccupancy.AccountRef(9L, 1L, 1L, false))));
        int qr = table.getQrVersion();
        int pin = table.getPinVersion();

        assertThatThrownBy(() -> service.setActive(ID, false)).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(e.getProperties()).containsEntry("code", "TABLE_HAS_OPEN_ACCOUNT");
            assertThat(e.getMessage()).isEqualTo(TableService.HAS_OPEN_ACCOUNT);
        });

        assertThat(table.isActive()).isTrue();
        assertThat(table.getQrVersion()).isEqualTo(qr);
        assertThat(table.getPinVersion()).isEqualTo(pin);
        verify(tables, never()).saveAndFlush(table);
    }

    @Test
    @DisplayName("H-09 desactivar una mesa libre sube la versión del QR una sola vez y no toca el PIN")
    void freeTableDeactivationBumpsQrOnce() {
        when(occupancy.occupiedTables()).thenReturn(Map.of());
        int qr = table.getQrVersion();
        int pin = table.getPinVersion();

        service.setActive(ID, false);

        assertThat(table.isActive()).isFalse();
        assertThat(table.getQrVersion()).isEqualTo(qr + 1);
        assertThat(table.getPinVersion()).isEqualTo(pin);
    }

    @Test
    @DisplayName("H-09 reactivar sube la versión del QR una sola vez; la ocupación no se consulta al activar")
    void reactivationBumpsQrOnce() {
        when(occupancy.occupiedTables()).thenReturn(Map.of());
        service.setActive(ID, false);
        int qr = table.getQrVersion();

        service.setActive(ID, true);

        assertThat(table.isActive()).isTrue();
        assertThat(table.getQrVersion()).isEqualTo(qr + 1);
    }

    @Test
    @DisplayName("H-09 pedir el estado actual no cambia nada y no consulta la ocupación")
    void sameStateChangesNothing() {
        int qr = table.getQrVersion();

        service.setActive(ID, true);

        assertThat(table.getQrVersion()).isEqualTo(qr);
        verify(occupancy, never()).occupiedTables();
        verify(tables, never()).saveAndFlush(table);
    }

    @Test
    @DisplayName("H-09 consultar el acceso vigente no cambia ninguna versión")
    void readingAccessDoesNotRotate() {
        when(tables.findById(ID)).thenReturn(Optional.of(table));
        int qr = table.getQrVersion();
        int pin = table.getPinVersion();

        TableService.Access first = service.access(ID);
        TableService.Access second = service.access(ID);

        assertThat(second.qrContent()).isEqualTo(first.qrContent());
        assertThat(second.pin()).isEqualTo(first.pin());
        assertThat(table.getQrVersion()).isEqualTo(qr);
        assertThat(table.getPinVersion()).isEqualTo(pin);
    }
}
