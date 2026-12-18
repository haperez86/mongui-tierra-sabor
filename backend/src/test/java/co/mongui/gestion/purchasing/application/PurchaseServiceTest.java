package co.mongui.gestion.purchasing.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.inventory.application.InventoryService;
import co.mongui.gestion.inventory.domain.InputUnit;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.purchasing.application.PurchaseService.Command;
import co.mongui.gestion.purchasing.application.PurchaseService.LineCommand;
import co.mongui.gestion.purchasing.domain.Purchase;
import co.mongui.gestion.purchasing.domain.PurchaseLine;
import co.mongui.gestion.purchasing.domain.PurchaseStatus;
import co.mongui.gestion.purchasing.domain.Supplier;
import co.mongui.gestion.purchasing.infrastructure.PurchaseLineRepository;
import co.mongui.gestion.purchasing.infrastructure.PurchaseRepository;
import co.mongui.gestion.purchasing.infrastructure.SupplierRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

class PurchaseServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-07T15:00:00Z");
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 7);

    private PurchaseRepository purchases;
    private PurchaseLineRepository lines;
    private SupplierRepository suppliers;
    private InventoryItemRepository items;
    private InventoryService inventory;
    private PurchaseService service;
    private Supplier supplier;
    private InventoryItem harina;
    private InventoryItem aceite;
    private final List<PurchaseLine> storedLines = new ArrayList<>();

    @BeforeEach
    void setUp() {
        purchases = mock(PurchaseRepository.class);
        lines = mock(PurchaseLineRepository.class);
        suppliers = mock(SupplierRepository.class);
        items = mock(InventoryItemRepository.class);
        inventory = mock(InventoryService.class);
        AppUserRepository users = mock(AppUserRepository.class);
        AppUser admin = mock(AppUser.class);
        when(admin.getId()).thenReturn(1L);
        when(admin.getFullName()).thenReturn("Administrador demo");
        when(users.findAllById(any())).thenReturn(List.of(admin));

        supplier = new Supplier("Plaza Mayorista", null, null, null, null, null, 1L, NOW);
        ReflectionTestUtils.setField(supplier, "id", 3L);
        when(suppliers.findById(3L)).thenReturn(Optional.of(supplier));
        when(suppliers.findAllById(any())).thenReturn(List.of(supplier));

        harina = item(10L, "Harina", UnitType.GRAM, "g");
        aceite = item(11L, "Aceite", UnitType.MILLILITER, "ml");
        when(items.findAllById(any())).thenAnswer(i -> {
            Set<Long> ids = Set.copyOf((java.util.Collection<Long>) i.getArgument(0));
            return List.of(harina, aceite).stream().filter(it -> ids.contains(it.getId())).toList();
        });
        when(inventory.previewPurchase(anyLong(), any(), any(), any())).thenAnswer(i -> {
            InputUnit unit = i.getArgument(2);
            return new InventoryService.PurchasePreview(BigDecimal.valueOf(1000), unit == null ? "g" : unit.label());
        });

        when(purchases.saveAndFlush(any())).thenAnswer(i -> {
            Purchase p = i.getArgument(0);
            if (p.getId() == null) {
                ReflectionTestUtils.setField(p, "id", 50L);
            }
            return p;
        });
        when(lines.saveAllAndFlush(any())).thenAnswer(i -> {
            List<PurchaseLine> given = i.getArgument(0);
            long next = 500;
            for (PurchaseLine l : given) {
                ReflectionTestUtils.setField(l, "id", next++);
            }
            storedLines.clear();
            storedLines.addAll(given);
            return given;
        });
        when(lines.findByPurchaseIdOrderByLineNumber(anyLong())).thenAnswer(i -> List.copyOf(storedLines));
        when(lines.findByPurchaseIdOrderByInventoryItemId(anyLong())).thenAnswer(i -> storedLines.stream()
                .sorted(java.util.Comparator.comparingLong(PurchaseLine::getInventoryItemId)).toList());
        when(inventory.receivePurchaseLine(any(), anyLong())).thenAnswer(i -> BigDecimal.valueOf(2000));

        service = new PurchaseService(purchases, lines, suppliers, items, inventory, users,
                Clock.fixed(NOW, ZoneOffset.UTC), ZoneId.of("America/Bogota"));
    }

    private static InventoryItem item(long id, String name, UnitType type, String unit) {
        InventoryItem i = new InventoryItem(name, ItemType.INGREDIENT, type, unit, null, NOW);
        ReflectionTestUtils.setField(i, "id", id);
        return i;
    }

    private static LineCommand line(long itemId, String qty, InputUnit unit, long cost) {
        return new LineCommand(itemId, new BigDecimal(qty), unit, null, cost);
    }

    private static Command draft(LineCommand... lines) {
        return new Command(3L, TODAY, "FAC-100", "Pedido semanal", List.of(lines));
    }

    private Purchase stored(PurchaseStatus status) {
        Purchase p = new Purchase(3L, TODAY, "FAC-100", null, 0, 1L, NOW);
        ReflectionTestUtils.setField(p, "id", 50L);
        if (status == PurchaseStatus.RECEIVED) {
            p.markReceived(1L, NOW);
        } else if (status == PurchaseStatus.CANCELLED) {
            p.cancel(1L, NOW);
        }
        when(purchases.lockById(50L)).thenReturn(Optional.of(p));
        when(purchases.findById(50L)).thenReturn(Optional.of(p));
        return p;
    }

    private void withTwoStoredLines() {
        storedLines.clear();
        PurchaseLine a = new PurchaseLine(50L, 1, 11L, null, new BigDecimal("2"), InputUnit.L, "l", 9000, 18000);
        PurchaseLine b = new PurchaseLine(50L, 2, 10L, null, new BigDecimal("5"), InputUnit.KG, "kg", 3000, 15000);
        ReflectionTestUtils.setField(a, "id", 500L);
        ReflectionTestUtils.setField(b, "id", 501L);
        storedLines.addAll(List.of(a, b));
    }

    // ---- borrador y cálculos ----

    @Test
    void aDraftWithSeveralLinesComputesSubtotalsAndTotalAndNeverTouchesStock() {
        var detail = service.create(draft(line(10, "5", InputUnit.KG, 3000), line(11, "2", InputUnit.L, 9000)), 1L);
        assertThat(detail.purchase().getStatus()).isEqualTo(PurchaseStatus.DRAFT);
        assertThat(detail.lines()).extracting(l -> l.line().getSubtotal()).containsExactly(15000L, 18000L);
        assertThat(detail.purchase().getTotal()).isEqualTo(33000L);
        assertThat(detail.lines()).extracting(l -> l.line().getLineNumber()).containsExactly(1, 2);
        assertThat(detail.lines()).extracting(PurchaseService.LineView::itemName).containsExactly("Harina", "Aceite");
        verify(inventory, never()).receivePurchaseLine(any(), anyLong()); // a draft does not move inventory
        assertThat(detail.purchase().getReceivedAt()).isNull();
    }

    @Test
    void fractionalQuantitiesRoundTheSubtotalToTheNearestPeso() {
        var detail = service.create(draft(line(10, "4.2", InputUnit.KG, 3333)), 1L); // 13998.6
        assertThat(detail.lines().get(0).line().getSubtotal()).isEqualTo(13999L);
        var half = service.create(draft(line(10, "0.5", InputUnit.KG, 3001)), 1L); // 1500.5 -> 1501 (HALF_UP)
        assertThat(half.lines().get(0).line().getSubtotal()).isEqualTo(1501L);
    }

    @Test
    void theLineKeepsWhatWasBoughtAsTyped() {
        var detail = service.create(draft(line(10, "5.50", InputUnit.KG, 3000)), 1L);
        PurchaseLine l = detail.lines().get(0).line();
        assertThat(l.getQuantity()).isEqualByComparingTo("5.5");
        assertThat(l.getInputUnit()).isEqualTo(InputUnit.KG);
        assertThat(l.getUnitCost()).isEqualTo(3000L);
        assertThat(l.getBaseQuantity()).isNull(); // only set when received
    }

    @Test
    void invalidQuantitiesAndCostsAreRejected() {
        assertThatThrownBy(() -> service.create(draft(line(10, "0", InputUnit.KG, 3000)), 1L)).hasMessageContaining("mayor que 0");
        assertThatThrownBy(() -> service.create(draft(line(10, "-1", InputUnit.KG, 3000)), 1L)).hasMessageContaining("mayor que 0");
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.KG, 0)), 1L)).hasMessageContaining("costo unitario");
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.KG, -5)), 1L)).hasMessageContaining("costo unitario");
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.KG, 100_000_001)), 1L)).hasMessageContaining("costo unitario");
        assertThatThrownBy(() -> service.create(draft(new LineCommand(10L, new BigDecimal("1"), InputUnit.KG, null, null)), 1L))
                .hasMessageContaining("costo unitario");
        verify(purchases, never()).saveAndFlush(any());
    }

    @Test
    void anOversizedSubtotalOrTotalIsRejectedBeforeAnyOverflow() {
        assertThatThrownBy(() -> service.create(draft(line(10, "99999999999", InputUnit.KG, 100_000_000)), 1L))
                .hasMessageContaining("demasiado grande");
    }

    @Test
    void theHeaderIsValidated() {
        assertThatThrownBy(() -> service.create(new Command(null, TODAY, null, null, List.of(line(10, "1", InputUnit.KG, 1))), 1L))
                .hasMessageContaining("proveedor");
        assertThatThrownBy(() -> service.create(new Command(3L, null, null, null, List.of(line(10, "1", InputUnit.KG, 1))), 1L))
                .hasMessageContaining("fecha");
        assertThatThrownBy(() -> service.create(new Command(3L, TODAY.plusDays(1), null, null, List.of(line(10, "1", InputUnit.KG, 1))), 1L))
                .hasMessageContaining("futura");
        assertThatThrownBy(() -> service.create(new Command(3L, TODAY, "d".repeat(41), null, List.of(line(10, "1", InputUnit.KG, 1))), 1L))
                .hasMessageContaining("40");
        assertThatThrownBy(() -> service.create(new Command(3L, TODAY, null, "n".repeat(301), List.of(line(10, "1", InputUnit.KG, 1))), 1L))
                .hasMessageContaining("300");
        assertThatThrownBy(() -> service.create(new Command(3L, TODAY, null, null, List.of()), 1L)).hasMessageContaining("líneas");
        assertThatThrownBy(() -> service.create(new Command(3L, TODAY, null, null, null), 1L)).hasMessageContaining("líneas");
    }

    @Test
    void todayInTheBusinessZoneIsAllowedEvenWhenUtcIsAlreadyTomorrow() {
        // 23:30 in Bogota on Dec 7 is Dec 8 04:30 UTC: a purchase dated Dec 7 is still "today".
        Instant late = Instant.parse("2026-12-08T04:30:00Z");
        PurchaseService lateService = new PurchaseService(purchases, lines, suppliers, items, inventory,
                mock(AppUserRepository.class), Clock.fixed(late, ZoneOffset.UTC), ZoneId.of("America/Bogota"));
        assertThat(lateService.create(draft(line(10, "1", InputUnit.KG, 1000)), 1L).purchase().getPurchaseDate()).isEqualTo(TODAY);
    }

    @Test
    void anItemCanAppearOnlyOnceAndMustExistAndBeActive() {
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.KG, 1000), line(10, "2", InputUnit.KG, 1000)), 1L))
                .hasMessageContaining("una sola vez");
        assertThatThrownBy(() -> service.create(draft(line(99, "1", InputUnit.KG, 1000)), 1L)).isInstanceOfSatisfying(
                BusinessException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
        harina.setActive(false);
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.KG, 1000)), 1L)).hasMessageContaining("inactivo");
    }

    @Test
    void anInactiveSupplierGetsNoNewPurchases() {
        supplier.setActive(false, 1L, NOW);
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.KG, 1000)), 1L))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void theSameDocumentOfASupplierCannotBeRegisteredTwice() {
        when(purchases.existsBySupplierIdAndDocumentNumberIgnoreCaseAndStatusNotAndIdNot(3L, "FAC-100",
                PurchaseStatus.CANCELLED, 0L)).thenReturn(true);
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.KG, 1000)), 1L))
                .hasMessageContaining("documento");
    }

    @Test
    void theUnitMustBeConvertibleToTheItemBaseUnit() {
        when(inventory.previewPurchase(10L, new BigDecimal("1"), InputUnit.L, null))
                .thenThrow(BusinessException.rule("La unidad l no es compatible con este artículo."));
        assertThatThrownBy(() -> service.create(draft(line(10, "1", InputUnit.L, 1000)), 1L)).hasMessageContaining("compatible");
        verify(purchases, never()).saveAndFlush(any());
    }

    // ---- edición ----

    @Test
    void editingADraftReplacesItsLinesAndRecomputesTheTotal() {
        Purchase p = stored(PurchaseStatus.DRAFT);
        var detail = service.update(50L, draft(line(10, "1", InputUnit.KG, 4000)), 1L);
        verify(lines).deleteByPurchaseId(50L);
        assertThat(p.getTotal()).isEqualTo(4000L);
        assertThat(detail.lines()).hasSize(1);
    }

    @Test
    void aReceivedOrCancelledPurchaseCannotBeEdited() {
        stored(PurchaseStatus.RECEIVED);
        assertThatThrownBy(() -> service.update(50L, draft(line(10, "1", InputUnit.KG, 4000)), 1L))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT));
        stored(PurchaseStatus.CANCELLED);
        assertThatThrownBy(() -> service.update(50L, draft(line(10, "1", InputUnit.KG, 4000)), 1L)).hasMessageContaining("cancelada");
        verify(lines, never()).deleteByPurchaseId(anyLong());
    }

    // ---- recepción ----

    @Test
    void receivingEntersEveryLineWithItsTraceabilityAndClosesThePurchase() {
        Purchase p = stored(PurchaseStatus.DRAFT);
        withTwoStoredLines();
        var detail = service.receive(50L, 7L);

        ArgumentCaptor<InventoryService.PurchaseEntry> entries = ArgumentCaptor.forClass(InventoryService.PurchaseEntry.class);
        InOrder order = inOrder(inventory);
        order.verify(inventory, org.mockito.Mockito.times(2)).receivePurchaseLine(entries.capture(), org.mockito.ArgumentMatchers.eq(7L));
        // items are locked in id order (10 then 11), whatever the order of the lines
        assertThat(entries.getAllValues()).extracting(InventoryService.PurchaseEntry::itemId).containsExactly(10L, 11L);
        InventoryService.PurchaseEntry first = entries.getAllValues().get(0);
        assertThat(first.purchaseId()).isEqualTo(50L);
        assertThat(first.purchaseLineId()).isEqualTo(501L);
        assertThat(first.supplierId()).isEqualTo(3L);
        assertThat(first.unitCost()).isEqualTo(3000L);
        assertThat(first.lineCost()).isEqualTo(15000L);
        assertThat(first.quantity()).isEqualByComparingTo("5");
        assertThat(first.unit()).isEqualTo(InputUnit.KG);
        assertThat(first.reason()).isEqualTo("Compra #50 · FAC-100");

        assertThat(p.getStatus()).isEqualTo(PurchaseStatus.RECEIVED);
        assertThat(p.getReceivedBy()).isEqualTo(7L);
        assertThat(p.getReceivedAt()).isEqualTo(NOW);
        assertThat(detail.lines()).extracting(l -> l.line().getBaseQuantity()).allSatisfy(q -> assertThat(q).isEqualByComparingTo("2000"));
    }

    @Test
    void aSecondReceptionRegistersNothing() {
        stored(PurchaseStatus.RECEIVED);
        withTwoStoredLines();
        assertThatThrownBy(() -> service.receive(50L, 7L)).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(e.getMessage()).contains("ya fue recibida");
        });
        verifyNoInteractions(inventory);
    }

    @Test
    void aCancelledPurchaseCannotBeReceived() {
        stored(PurchaseStatus.CANCELLED);
        assertThatThrownBy(() -> service.receive(50L, 7L)).hasMessageContaining("cancelada");
        verifyNoInteractions(inventory);
    }

    @Test
    void ifOneLineFailsTheWholeReceptionFailsAndThePurchaseStaysADraft() {
        Purchase p = stored(PurchaseStatus.DRAFT);
        withTwoStoredLines();
        when(inventory.receivePurchaseLine(any(), anyLong())).thenReturn(BigDecimal.valueOf(2000))
                .thenThrow(BusinessException.coded(HttpStatus.CONFLICT, "ITEM_INACTIVE", "El artículo \"Aceite\" está inactivo."));
        assertThatThrownBy(() -> service.receive(50L, 7L)).hasMessageContaining("inactivo");
        // the exception rolls the transaction back: the purchase was never marked received (no partial receptions)
        assertThat(p.getStatus()).isEqualTo(PurchaseStatus.DRAFT);
        assertThat(p.getReceivedAt()).isNull();
    }

    @Test
    void aPurchaseOfAnInactiveSupplierCannotBeReceived() {
        stored(PurchaseStatus.DRAFT);
        withTwoStoredLines();
        supplier.setActive(false, 1L, NOW);
        assertThatThrownBy(() -> service.receive(50L, 7L)).hasMessageContaining("proveedor");
        verifyNoInteractions(inventory);
    }

    @Test
    void anUnknownPurchaseIs404() {
        when(purchases.lockById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.receive(99L, 1L)).isInstanceOfSatisfying(BusinessException.class,
                e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    // ---- cancelación ----

    @Test
    void aDraftIsCancelledWithoutMovingInventoryButAReceivedPurchaseIsNot() {
        Purchase p = stored(PurchaseStatus.DRAFT);
        var detail = service.cancel(50L, 4L);
        assertThat(p.getStatus()).isEqualTo(PurchaseStatus.CANCELLED);
        assertThat(p.getCancelledBy()).isEqualTo(4L);
        assertThat(detail.purchase().getCancelledAt()).isEqualTo(NOW);
        verifyNoInteractions(inventory);

        assertThatThrownBy(() -> service.cancel(50L, 4L)).hasMessageContaining("ya está cancelada");
        stored(PurchaseStatus.RECEIVED);
        assertThatThrownBy(() -> service.cancel(50L, 4L)).hasMessageContaining("recibida");
    }

    @Test
    void listingRejectsAnInvalidRangeOrPaging() {
        var filter = new PurchaseService.Filter(null, null, null, TODAY, TODAY.minusDays(1));
        assertThatThrownBy(() -> service.list(filter, 0, 20)).hasMessageContaining("fecha final");
        var ok = new PurchaseService.Filter(null, null, null, null, null);
        assertThatThrownBy(() -> service.list(ok, -1, 20)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list(ok, 0, 0)).isInstanceOf(BusinessException.class);
    }
}
