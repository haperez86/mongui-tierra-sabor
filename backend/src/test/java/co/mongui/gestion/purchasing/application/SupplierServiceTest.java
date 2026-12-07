package co.mongui.gestion.purchasing.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.purchasing.application.SupplierService.Data;
import co.mongui.gestion.purchasing.domain.Supplier;
import co.mongui.gestion.purchasing.infrastructure.SupplierRepository;
import co.mongui.gestion.shared.error.BusinessException;

class SupplierServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-07T15:00:00Z");

    private SupplierRepository repository;
    private SupplierService service;

    @BeforeEach
    void setUp() {
        repository = mock(SupplierRepository.class);
        when(repository.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        service = new SupplierService(repository, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static Supplier existing(long id) {
        Supplier s = new Supplier("Plaza Mayorista", "900123456-1", "Ana", "3001234567", "ana@plaza.co", "Calle 1", 1L,
                NOW.minusSeconds(3600));
        ReflectionTestUtils.setField(s, "id", id);
        return s;
    }

    private static Data minimal(String name) {
        return new Data(name, null, null, null, null, null);
    }

    @Test
    void createTrimsTextAndKeepsOptionalFieldsEmpty() {
        Supplier saved = service.create(new Data("  Plaza Mayorista ", "  ", " Ana ", "", null, "  Calle 1 "), 7L);
        assertThat(saved.getName()).isEqualTo("Plaza Mayorista");
        assertThat(saved.getTaxId()).isNull();
        assertThat(saved.getContactName()).isEqualTo("Ana");
        assertThat(saved.getPhone()).isNull();
        assertThat(saved.getAddress()).isEqualTo("Calle 1");
        assertThat(saved.isActive()).isTrue();
        assertThat(saved.getCreatedAt()).isEqualTo(NOW);
    }

    @Test
    void theNameIsRequiredAndBounded() {
        assertThatThrownBy(() -> service.create(minimal("   "), 1L)).isInstanceOf(BusinessException.class)
                .hasMessageContaining("obligatorio");
        assertThatThrownBy(() -> service.create(minimal("x".repeat(121)), 1L)).isInstanceOf(BusinessException.class)
                .hasMessageContaining("120");
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void everyOptionalFieldHasItsLimit() {
        assertThatThrownBy(() -> service.create(new Data("A", "1".repeat(31), null, null, null, null), 1L))
                .hasMessageContaining("30");
        assertThatThrownBy(() -> service.create(new Data("A", null, "c".repeat(81), null, null, null), 1L))
                .hasMessageContaining("80");
        assertThatThrownBy(() -> service.create(new Data("A", null, null, null, null, "d".repeat(151)), 1L))
                .hasMessageContaining("150");
    }

    @Test
    void aDuplicateNameOrTaxIdIsRejectedWithItsOwnCode() {
        when(repository.existsByNameIgnoreCase("Plaza")).thenReturn(true);
        assertThatThrownBy(() -> service.create(minimal("Plaza"), 1L)).isInstanceOfSatisfying(BusinessException.class,
                e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getMessage()).isEqualTo(SupplierService.DUPLICATE_NAME);
                });
        when(repository.existsByTaxIdIgnoreCase("900")).thenReturn(true);
        assertThatThrownBy(() -> service.create(new Data("Otra", "900", null, null, null, null), 1L))
                .hasMessage(SupplierService.DUPLICATE_TAX_ID);
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void theUniqueIndexIsTheSafetyNetForSimultaneousSignUps() {
        when(repository.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("dup",
                new RuntimeException("duplicate key value violates unique constraint \"uq_supplier_tax_id\"")));
        assertThatThrownBy(() -> service.create(new Data("Nuevo", "900", null, null, null, null), 1L))
                .hasMessage(SupplierService.DUPLICATE_TAX_ID);
    }

    @Test
    void updateChangesTheDataAndRecordsWhoAndWhen() {
        Supplier supplier = existing(5L);
        when(repository.findById(5L)).thenReturn(Optional.of(supplier));
        Supplier updated = service.update(5L, new Data("Plaza Central", null, "Luis", "3109998888", null, null), 9L);
        assertThat(updated.getName()).isEqualTo("Plaza Central");
        assertThat(updated.getTaxId()).isNull(); // optional: it can be cleared
        assertThat(updated.getContactName()).isEqualTo("Luis");
        assertThat(updated.getUpdatedAt()).isEqualTo(NOW);
        assertThat(ReflectionTestUtils.getField(updated, "updatedBy")).isEqualTo(9L);
    }

    @Test
    void updateIgnoresItsOwnNameButNotAnotherSupplierSName() {
        when(repository.findById(5L)).thenReturn(Optional.of(existing(5L)));
        when(repository.existsByNameIgnoreCaseAndIdNot("Otro", 5L)).thenReturn(true);
        assertThatThrownBy(() -> service.update(5L, minimal("Otro"), 1L)).hasMessage(SupplierService.DUPLICATE_NAME);
        assertThat(service.update(5L, minimal("Plaza Mayorista"), 1L).getName()).isEqualTo("Plaza Mayorista");
    }

    @Test
    void unknownSuppliersAre404() {
        when(repository.findById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.get(99L)).isInstanceOfSatisfying(BusinessException.class,
                e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
        assertThatThrownBy(() -> service.update(99L, minimal("A"), 1L)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.setActive(99L, false, 1L)).isInstanceOf(BusinessException.class);
    }

    @Test
    void deactivatingAndReactivatingKeepsTheSupplierAndItsHistory() {
        Supplier supplier = existing(5L);
        when(repository.findById(5L)).thenReturn(Optional.of(supplier));
        assertThat(service.setActive(5L, false, 2L).isActive()).isFalse();
        assertThat(service.setActive(5L, true, 2L).isActive()).isTrue();
        verify(repository, never()).delete(any(Supplier.class));
        verify(repository, never()).deleteById(any());
    }

    @Test
    void listingRejectsInvalidPagingAndTooLongSearches() {
        assertThatThrownBy(() -> service.list(null, null, -1, 20)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list(null, null, 0, 0)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list("x".repeat(61), null, 0, 20)).isInstanceOf(BusinessException.class);
    }
}
