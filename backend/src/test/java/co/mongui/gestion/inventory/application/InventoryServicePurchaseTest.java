package co.mongui.gestion.inventory.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.inventory.application.InventoryService.MovementCommand;
import co.mongui.gestion.inventory.application.InventoryService.PurchaseEntry;
import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.InventoryItemPresentation;
import co.mongui.gestion.inventory.domain.InventoryMovement;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.inventory.domain.ReasonCode;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.inventory.infrastructure.InventoryItemPresentationRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryMovementRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** Entrada por compra recibida y la entrada manual que comparte su conversión de cantidades. */
class InventoryServicePurchaseTest {

    private static final Instant NOW = Instant.parse("2026-12-07T15:00:00Z");

    private InventoryItemRepository items;
    private InventoryMovementRepository movements;
    private InventoryItemPresentationRepository presentations;
    private InventoryService service;
    private InventoryItem harina;

    @BeforeEach
    void setUp() {
        items = mock(InventoryItemRepository.class);
        movements = mock(InventoryMovementRepository.class);
        presentations = mock(InventoryItemPresentationRepository.class);
        AppUserRepository users = mock(AppUserRepository.class);
        harina = item(10L, "Harina", UnitType.GRAM, "g");
        when(items.lockById(10L)).thenAnswer(i -> Optional.of(harina));
        when(items.findById(10L)).thenAnswer(i -> Optional.of(harina));
        when(movements.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        service = new InventoryService(items, movements, presentations, mock(RecipeLineRepository.class),
                new UnitConversion(500), mock(ProductRepository.class), users, Clock.fixed(NOW, ZoneOffset.UTC),
                ZoneId.of("America/Bogota"));
    }

    private static InventoryItem item(long id, String name, UnitType type, String unit) {
        InventoryItem i = new InventoryItem(name, ItemType.INGREDIENT, type, unit, null, NOW);
        ReflectionTestUtils.setField(i, "id", id);
        return i;
    }

    private static PurchaseEntry entry(BigDecimal qty, InputUnit unit, Long presentationId) {
        return new PurchaseEntry(10L, qty, unit, presentationId, 50L, 501L, 3L, 3000L, 15000L, "Compra #50");
    }

    private InventoryMovement saved() {
        ArgumentCaptor<InventoryMovement> captor = ArgumentCaptor.forClass(InventoryMovement.class);
        verify(movements).saveAndFlush(captor.capture());
        return captor.getValue();
    }

    @Test
    void receivingALineAddsTheStockAndKeepsTheFullPurchaseTrace() {
        long entered = service.receivePurchaseLine(entry(new BigDecimal("5"), InputUnit.KG, null), 7L);

        assertThat(entered).isEqualTo(5000L);
        assertThat(harina.getQuantityOnHand()).isEqualTo(5000L);
        InventoryMovement m = saved();
        assertThat(m.getType()).isEqualTo(MovementType.ENTRY);
        assertThat(m.getReasonCode()).isEqualTo(ReasonCode.PURCHASE);
        assertThat(m.getQuantityChange()).isEqualTo(5000L);
        assertThat(m.getQuantityAfter()).isEqualTo(5000L);
        assertThat(m.getPurchaseId()).isEqualTo(50L);
        assertThat(m.getSupplierId()).isEqualTo(3L);
        assertThat(m.getUnitCost()).isEqualTo(3000L);
        assertThat(m.getLineCost()).isEqualTo(15000L);
        assertThat(m.getUserId()).isEqualTo(7L);
        assertThat(m.getCreatedAt()).isEqualTo(NOW);
        assertThat(m.getInputQuantity()).isEqualByComparingTo("5");
        assertThat(m.getInputLabel()).isEqualTo("kg");
        assertThat(m.getReason()).isEqualTo("Compra #50");
    }

    @Test
    void stockAddsUpOnTopOfTheExistingQuantity() {
        harina.apply(2500);
        service.receivePurchaseLine(entry(new BigDecimal("1.5"), InputUnit.KG, null), 7L);
        assertThat(harina.getQuantityOnHand()).isEqualTo(4000L);
        assertThat(saved().getQuantityAfter()).isEqualTo(4000L);
    }

    @Test
    void aPresentationIsConvertedWithItsOwnBaseQuantity() {
        InventoryItemPresentation bulto = new InventoryItemPresentation(10L, "Bulto", 50_000L, NOW);
        when(presentations.findById(20L)).thenReturn(Optional.of(bulto));
        long entered = service.receivePurchaseLine(entry(new BigDecimal("3"), null, 20L), 7L);
        assertThat(entered).isEqualTo(150_000L);
        assertThat(saved().getInputLabel()).isEqualTo("3 x Bulto (50 kg)");
    }

    @Test
    void anInactiveItemCannotReceiveAPurchase() {
        harina.setActive(false);
        assertThatThrownBy(() -> service.receivePurchaseLine(entry(new BigDecimal("1"), InputUnit.KG, null), 7L))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getMessage()).contains("Harina");
                });
        verify(movements, never()).saveAndFlush(any());
        assertThat(harina.getQuantityOnHand()).isZero();
    }

    @Test
    void anIncompatibleUnitOrANonPositiveQuantityEntersNothing() {
        assertThatThrownBy(() -> service.receivePurchaseLine(entry(new BigDecimal("1"), InputUnit.L, null), 7L))
                .hasMessageContaining("no es compatible");
        assertThatThrownBy(() -> service.receivePurchaseLine(entry(new BigDecimal("0"), InputUnit.KG, null), 7L))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.receivePurchaseLine(entry(new BigDecimal("-2"), InputUnit.KG, null), 7L))
                .isInstanceOf(BusinessException.class);
        verify(movements, never()).saveAndFlush(any());
        assertThat(harina.getQuantityOnHand()).isZero();
    }

    @Test
    void theStockCeilingIsRespected() {
        harina.apply(InventoryItem.MAX_ON_HAND - 500);
        assertThatThrownBy(() -> service.receivePurchaseLine(entry(new BigDecimal("1"), InputUnit.KG, null), 7L))
                .hasMessageContaining("no puede superar");
        assertThat(harina.getQuantityOnHand()).isEqualTo(InventoryItem.MAX_ON_HAND - 500);
    }

    @Test
    void previewConvertsWithoutWritingAnything() {
        var preview = service.previewPurchase(10L, new BigDecimal("2.5"), InputUnit.KG, null);
        assertThat(preview.baseQuantity()).isEqualTo(2500L);
        assertThat(preview.unitLabel()).isEqualTo("kg");
        assertThat(service.previewPurchase(10L, new BigDecimal("400"), null, null).unitLabel()).isEqualTo("g");
        verify(movements, never()).saveAndFlush(any());
        assertThat(harina.getQuantityOnHand()).isZero();
        assertThatThrownBy(() -> service.previewPurchase(99L, BigDecimal.ONE, InputUnit.KG, null))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    @Test
    void aPresentationOfAnotherItemIsRejected() {
        InventoryItemPresentation other = new InventoryItemPresentation(11L, "Caja", 1000L, NOW);
        when(presentations.findById(21L)).thenReturn(Optional.of(other));
        assertThatThrownBy(() -> service.previewPurchase(10L, BigDecimal.ONE, null, 21L)).isInstanceOf(BusinessException.class);
    }

    // The manual entry shares the conversion with purchases: its previous behavior must still hold.

    @Test
    void aManualEntryStillConvertsUnitsPresentationsAndTheBaseUnit() {
        service.move(10L, new MovementCommand(MovementType.ENTRY, new BigDecimal("2"), null, null, InputUnit.KG, null,
                ReasonCode.OTHER, "Donación"), 1L);
        assertThat(harina.getQuantityOnHand()).isEqualTo(2000L);

        InventoryItemPresentation bulto = new InventoryItemPresentation(10L, "Bulto", 50_000L, NOW);
        when(presentations.findById(20L)).thenReturn(Optional.of(bulto));
        service.move(10L, new MovementCommand(MovementType.ENTRY, new BigDecimal("1"), null, null, null, 20L,
                ReasonCode.PURCHASE, null), 1L);
        assertThat(harina.getQuantityOnHand()).isEqualTo(52_000L);

        service.move(10L, new MovementCommand(MovementType.ENTRY, new BigDecimal("300"), null, null, null, null,
                ReasonCode.OTHER, "Base"), 1L);
        assertThat(harina.getQuantityOnHand()).isEqualTo(52_300L);

        ArgumentCaptor<InventoryMovement> captor = ArgumentCaptor.forClass(InventoryMovement.class);
        verify(movements, org.mockito.Mockito.times(3)).saveAndFlush(captor.capture());
        assertThat(captor.getAllValues()).extracting(InventoryMovement::getInputLabel)
                .containsExactly("kg", "1 x Bulto (50 kg)", null);
        // a manual entry never carries a purchase trace
        assertThat(captor.getAllValues()).allSatisfy(m -> {
            assertThat(m.getPurchaseId()).isNull();
            assertThat(m.getSupplierId()).isNull();
            assertThat(m.getUnitCost()).isNull();
        });
    }

    @Test
    void aManualEntryStillRejectsAnInactivePresentationAndAnIncompatibleUnit() {
        InventoryItemPresentation off = new InventoryItemPresentation(10L, "Bulto", 50_000L, NOW);
        off.setActive(false);
        when(presentations.findById(20L)).thenReturn(Optional.of(off));
        assertThatThrownBy(() -> service.move(10L, new MovementCommand(MovementType.ENTRY, BigDecimal.ONE, null, null,
                null, 20L, ReasonCode.PURCHASE, null), 1L)).hasMessageContaining("desactivada");
        assertThatThrownBy(() -> service.move(10L, new MovementCommand(MovementType.ENTRY, BigDecimal.ONE, null, null,
                InputUnit.L, null, ReasonCode.PURCHASE, null), 1L)).hasMessageContaining("no es compatible");
    }
}
