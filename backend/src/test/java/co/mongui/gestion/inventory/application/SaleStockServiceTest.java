package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.inventory.application.SaleStockService.Sale;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.InventoryMovement;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.inventory.domain.RecipeLine;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryMovementRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/** Descuento y reposición por comanda (4B) sin base de datos: reglas, orden y todo-o-nada. */
class SaleStockServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-06T18:00:00Z");
    private static final long USER = 4L;

    private ProductRepository products;
    private RecipeLineRepository recipes;
    private InventoryItemRepository items;
    private InventoryMovementRepository movements;
    private SaleStockService service;

    @BeforeEach
    void setUp() {
        products = mock(ProductRepository.class);
        recipes = mock(RecipeLineRepository.class);
        items = mock(InventoryItemRepository.class);
        movements = mock(InventoryMovementRepository.class);
        service = new SaleStockService(products, recipes, items, movements);
    }

    private InventoryItem item(long id, String name, long onHand, boolean active) {
        InventoryItem item = new InventoryItem(name, ItemType.INGREDIENT, UnitType.GRAM, "g", null, NOW);
        ReflectionTestUtils.setField(item, "id", id);
        ReflectionTestUtils.setField(item, "quantityOnHand", BigDecimal.valueOf(onHand).setScale(3));
        item.setActive(active);
        when(items.lockById(id)).thenReturn(Optional.of(item));
        return item;
    }

    private Product product(long id, String name) {
        Product product = mock(Product.class);
        when(product.getId()).thenReturn(id);
        when(product.getName()).thenReturn(name);
        when(products.lockById(id)).thenReturn(Optional.of(product));
        return product;
    }

    private Product itemProduct(long id, String name, long itemId, int unitsPerSale) {
        Product product = product(id, name);
        when(product.getStockMode()).thenReturn(co.mongui.gestion.menu.domain.StockMode.ITEM);
        when(product.getInventoryItemId()).thenReturn(itemId);
        when(product.getUnitsPerSale()).thenReturn(unitsPerSale);
        return product;
    }

    private Product recipeProduct(long id, String name, RecipeLine... lines) {
        Product product = product(id, name);
        when(product.getStockMode()).thenReturn(co.mongui.gestion.menu.domain.StockMode.RECIPE);
        when(recipes.findByProducts(any())).thenReturn(List.of(lines));
        return product;
    }

    private static RecipeLine line(long productId, long itemId, long quantity) {
        return new RecipeLine(productId, itemId, BigDecimal.valueOf(quantity), 0);
    }

    @SuppressWarnings("unchecked")
    private List<InventoryMovement> saved() {
        ArgumentCaptor<List<InventoryMovement>> captor = ArgumentCaptor.forClass(List.class);
        verify(movements).saveAllAndFlush(captor.capture());
        return captor.getValue();
    }

    @Test
    void itemModeDeductsQuantityTimesUnitsPerSale() {
        InventoryItem cola = item(1, "Gaseosa", 10, true);
        itemProduct(20, "Gaseosa", 1, 2);

        service.deduct(List.of(new Sale(100, 20, 3)), USER, NOW);

        assertThat(cola.getQuantityOnHand()).isEqualByComparingTo("4");
        InventoryMovement m = saved().get(0);
        assertThat(m.getType()).isEqualTo(MovementType.SALE);
        assertThat(m.getQuantityChange()).isEqualByComparingTo("-6");
        assertThat(m.getQuantityAfter()).isEqualByComparingTo("4");
        assertThat(m.getCommandItemId()).isEqualTo(100);
        assertThat(m.getUserId()).isEqualTo(USER);
    }

    @Test
    void optionLinkedToAnItemDeductsThatItemInsteadOfTheProductStock() {
        InventoryItem generic = item(1, "Gaseosa genérica", 10, true);
        InventoryItem apple = item(7, "Gaseosa de manzana", 10, true);
        itemProduct(20, "Gaseosa personal", 1, 1);

        service.deduct(List.of(new Sale(100, 20, 3, List.of(
                new SaleStockService.OptionStock(7, new BigDecimal("1.000"), "Manzana")))), USER, NOW);

        assertThat(apple.getQuantityOnHand()).isEqualByComparingTo("7");
        assertThat(generic.getQuantityOnHand()).isEqualByComparingTo("10");
        assertThat(saved()).singleElement().satisfies(m -> {
            assertThat(m.getItem().getId()).isEqualTo(7L);
            assertThat(m.getQuantityChange()).isEqualByComparingTo("-3");
        });
    }

    @Test
    void optionWithoutInventoryFallsBackToTheBaseProduct() {
        InventoryItem generic = item(1, "Gaseosa genérica", 10, true);
        itemProduct(20, "Gaseosa personal", 1, 1);

        service.deduct(List.of(new Sale(100, 20, 2, List.of())), USER, NOW);

        assertThat(generic.getQuantityOnHand()).isEqualByComparingTo("8");
    }

    @Test
    void optionStockIsSummedPerItemAndUnitsPerSaleCanBeDecimal() {
        InventoryItem syrup = item(7, "Jarabe", 5, true);
        itemProduct(20, "Limonada", 1, 1);

        service.deduct(List.of(new Sale(100, 20, 4, List.of(
                new SaleStockService.OptionStock(7, new BigDecimal("0.250"), "Cereza"),
                new SaleStockService.OptionStock(7, new BigDecimal("0.500"), "Extra")))), USER, NOW);

        // One movement per (line, item): 4 x (0,250 + 0,500) = 3.
        assertThat(syrup.getQuantityOnHand()).isEqualByComparingTo("2");
        assertThat(saved()).singleElement().satisfies(m -> assertThat(m.getQuantityChange()).isEqualByComparingTo("-3"));
    }

    @Test
    void soldOutOptionItemRejectsTheWholeCommand() {
        item(7, "Gaseosa de uva", 1, true);
        itemProduct(20, "Gaseosa personal", 1, 1);

        assertThatThrownBy(() -> service.deduct(List.of(new Sale(100, 20, 2, List.of(
                new SaleStockService.OptionStock(7, BigDecimal.ONE, "Uva")))), USER, NOW))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getProperties()).containsEntry("code", SaleStockService.INSUFFICIENT_STOCK)
                            .containsEntry("itemId", 7L);
                });
        verify(movements, never()).saveAllAndFlush(any());
    }

    @Test
    void recipeModeDeductsEveryIngredientPerPortion() {
        InventoryItem papa = item(1, "Papa", 1000, true);
        InventoryItem trucha = item(2, "Trucha", 900, true);
        recipeProduct(30, "Trucha frita", line(30, 1, 200), line(30, 2, 300));

        service.deduct(List.of(new Sale(100, 30, 2)), USER, NOW);

        assertThat(papa.getQuantityOnHand()).isEqualByComparingTo("600");
        assertThat(trucha.getQuantityOnHand()).isEqualByComparingTo("300");
        assertThat(saved()).hasSize(2).allSatisfy(m -> assertThat(m.getType()).isEqualTo(MovementType.SALE));
    }

    @Test
    void decimalRecipeQuantitiesAreDeductedExactly() {
        // 6,850 g of saffron per portion, 3 portions: 20,550 g with no floating point drift.
        InventoryItem saffron = item(1, "Azafrán", 100, true);
        recipeProduct(30, "Paella", new RecipeLine(30L, 1L, new BigDecimal("6.850"), 0));

        service.deduct(List.of(new Sale(100, 30, 3)), USER, NOW);

        assertThat(saffron.getQuantityOnHand()).isEqualByComparingTo("79.45");
        assertThat(saved()).singleElement().satisfies(m -> {
            assertThat(m.getQuantityChange()).isEqualByComparingTo("-20.55");
            assertThat(m.getQuantityAfter()).isEqualByComparingTo("79.45");
        });
    }

    @Test
    void decimalDeductionThatDoesNotFitReportsTheExactMissingAmount() {
        item(1, "Azafrán", 20, true);
        recipeProduct(30, "Paella", new RecipeLine(30L, 1L, new BigDecimal("6.850"), 0));

        assertThatThrownBy(() -> service.deduct(List.of(new Sale(100, 30, 3)), USER, NOW))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.getProperties())
                        .containsEntry("missing", new BigDecimal("0.55")));
    }

    @Test
    void unmanagedProductsCreateNoMovements() {
        Product free = product(40, "Servicio");
        when(free.getStockMode()).thenReturn(co.mongui.gestion.menu.domain.StockMode.NONE);

        service.deduct(List.of(new Sale(100, 40, 1)), USER, NOW);

        verify(movements, never()).saveAllAndFlush(any());
        verify(items, never()).lockById(any());
    }

    @Test
    void demandIsSummedPerItemBeforeChecking() {
        // Dos platos que comparten ingrediente: cada uno alcanza solo, los dos juntos no.
        InventoryItem papa = item(1, "Papa", 500, true);
        recipeProduct(30, "Papas", line(30, 1, 300));

        assertThatThrownBy(() -> service.deduct(List.of(new Sale(100, 30, 1), new Sale(101, 30, 1)), USER, NOW))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getProperties()).containsEntry("code", "INSUFFICIENT_STOCK")
                            .containsEntry("itemName", "Papa").containsEntry("required", BigDecimal.valueOf(600))
                            .containsEntry("available", BigDecimal.valueOf(500))
                            .containsEntry("missing", BigDecimal.valueOf(100));
                    assertThat(e.getMessage()).contains("Papa").contains("Papas").contains("100 g");
                });
        assertThat(papa.getQuantityOnHand()).isEqualByComparingTo("500");
        verify(movements, never()).saveAllAndFlush(any());
    }

    @Test
    void nothingIsDeductedWhenOneItemIsShort() {
        InventoryItem papa = item(1, "Papa", 1000, true);
        InventoryItem trucha = item(2, "Trucha", 100, true);
        recipeProduct(30, "Trucha frita", line(30, 1, 200), line(30, 2, 300));

        assertThatThrownBy(() -> service.deduct(List.of(new Sale(100, 30, 1)), USER, NOW))
                .isInstanceOf(BusinessException.class);

        assertThat(papa.getQuantityOnHand()).isEqualByComparingTo("1000");
        assertThat(trucha.getQuantityOnHand()).isEqualByComparingTo("100");
        verify(movements, never()).saveAllAndFlush(any());
    }

    @Test
    void exactStockIsEnoughAndLeavesZero() {
        InventoryItem papa = item(1, "Papa", 300, true);
        recipeProduct(30, "Papas", line(30, 1, 300));

        service.deduct(List.of(new Sale(100, 30, 1)), USER, NOW);

        assertThat(papa.getQuantityOnHand()).isZero();
    }

    @Test
    void inactiveItemIsRejectedWithItsCode() {
        item(1, "Papa", 1000, false);
        recipeProduct(30, "Papas", line(30, 1, 100));

        assertThatThrownBy(() -> service.deduct(List.of(new Sale(100, 30, 1)), USER, NOW))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getProperties()).containsEntry("code", "ITEM_INACTIVE");
                });
        verify(movements, never()).saveAllAndFlush(any());
    }

    @Test
    void itemsAreLockedInAscendingIdOrder() {
        item(5, "Cebolla", 1000, true);
        item(2, "Papa", 1000, true);
        recipeProduct(30, "Plato", line(30, 5, 10), line(30, 2, 10));

        service.deduct(List.of(new Sale(100, 30, 1)), USER, NOW);

        var order = org.mockito.Mockito.inOrder(items);
        order.verify(items).lockById(2L);
        order.verify(items).lockById(5L);
    }

    @Test
    void quantityAfterChainsAcrossDishesOfTheSameItem() {
        item(1, "Papa", 1000, true);
        recipeProduct(30, "Papas", line(30, 1, 300));

        service.deduct(List.of(new Sale(100, 30, 1), new Sale(101, 30, 1)), USER, NOW);

        assertThat(saved()).extracting(m -> m.getQuantityAfter().intValueExact()).containsExactly(700, 400);
    }

    @Test
    void aDuplicateDeductionLosesToTheUniqueKeyAndIsReportedAsConflict() {
        item(1, "Papa", 1000, true);
        recipeProduct(30, "Papas", line(30, 1, 100));
        when(movements.saveAllAndFlush(any())).thenThrow(integrity(
                "ERROR: duplicate key value violates unique constraint \"uq_movement_command_item_item_type\""));

        assertThatThrownBy(() -> service.deduct(List.of(new Sale(100, 30, 1)), USER, NOW))
                .isInstanceOfSatisfying(BusinessException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(e.getMessage()).isEqualTo("El inventario de este plato ya se registró.");
                });
    }

    @Test
    void anIntegrityErrorThatIsNotTheDuplicateKeyIsNotReportedAsAlreadyRegistered() {
        item(1, "Papa", 1000, true);
        recipeProduct(30, "Papas", line(30, 1, 100));
        DataIntegrityViolationException tooLong = integrity("ERROR: value too long for type character varying(12)");
        when(movements.saveAllAndFlush(any())).thenThrow(tooLong);

        assertThatThrownBy(() -> service.deduct(List.of(new Sale(100, 30, 1)), USER, NOW)).isSameAs(tooLong);
    }

    @Test
    void restoreAlsoKeepsTheRealCauseOfAnIntegrityErrorThatIsNotTheDuplicateKey() {
        item(1, "Papa", 700, true);
        InventoryMovement sold = InventoryMovement.forCommandItem(item(1, "Papa", 700, true), MovementType.SALE,
                BigDecimal.valueOf(-300), BigDecimal.valueOf(700), "Venta: Papas", 100L, USER, NOW);
        when(movements.findByCommandItem(100L, MovementType.SALE)).thenReturn(List.of(sold));
        when(movements.findByCommandItem(100L, MovementType.SALE_REVERSAL)).thenReturn(List.of());
        DataIntegrityViolationException tooLong = integrity("ERROR: value too long for type character varying(12)");
        when(movements.saveAllAndFlush(any())).thenThrow(tooLong);

        assertThatThrownBy(() -> service.restore(100L, USER, NOW)).isSameAs(tooLong);
    }

    /** Como llega de Spring: la excepción de integridad envuelve la de PostgreSQL con el mensaje real. */
    private static DataIntegrityViolationException integrity(String postgresMessage) {
        return new DataIntegrityViolationException("could not execute statement",
                new java.sql.SQLException(postgresMessage));
    }

    @Test
    void restoreReturnsExactlyWhatWasDeductedIgnoringTheCurrentRecipe() {
        InventoryItem papa = item(1, "Papa", 700, true);
        InventoryItem trucha = item(2, "Trucha", 300, true);
        // La receta de hoy ya no es la de entonces: no se consulta.
        when(movements.findByCommandItem(100L, MovementType.SALE)).thenReturn(List.of(
                InventoryMovement.forCommandItem(papa, MovementType.SALE, BigDecimal.valueOf(-300), BigDecimal.valueOf(700), "Venta", 100, USER, NOW),
                InventoryMovement.forCommandItem(trucha, MovementType.SALE, BigDecimal.valueOf(-200), BigDecimal.valueOf(300), "Venta", 100, USER, NOW)));
        when(movements.findByCommandItem(100L, MovementType.SALE_REVERSAL)).thenReturn(List.of());

        service.restore(100, USER, NOW);

        assertThat(papa.getQuantityOnHand()).isEqualByComparingTo("1000");
        assertThat(trucha.getQuantityOnHand()).isEqualByComparingTo("500");
        List<InventoryMovement> back = saved();
        assertThat(back).extracting(InventoryMovement::getType)
                .containsOnly(MovementType.SALE_REVERSAL);
        assertThat(back).extracting(m -> m.getQuantityChange().intValueExact()).containsExactly(300, 200);
        verify(recipes, never()).findByProducts(any());
    }

    @Test
    void restoreOfADirectDrinkUsesTheOriginalMovementNotTheCurrentProduct() {
        InventoryItem cola = item(1, "Gaseosa", 4, true);
        when(movements.findByCommandItem(100L, MovementType.SALE)).thenReturn(List.of(
                InventoryMovement.forCommandItem(cola, MovementType.SALE, BigDecimal.valueOf(-2), BigDecimal.valueOf(4), "Venta", 100, USER, NOW)));
        when(movements.findByCommandItem(100L, MovementType.SALE_REVERSAL)).thenReturn(List.of());

        service.restore(100, USER, NOW);
        service.restore(100, USER, NOW); // el segundo intento ve la reposición ya registrada

        verify(products, never()).lockById(any());
        verify(recipes, never()).findByProducts(any());
    }

    @Test
    void restoreDoesNothingWithoutADeductionOrWhenAlreadyRestored() {
        when(movements.findByCommandItem(100L, MovementType.SALE)).thenReturn(List.of());
        service.restore(100, USER, NOW);

        InventoryItem papa = item(1, "Papa", 700, true);
        when(movements.findByCommandItem(101L, MovementType.SALE)).thenReturn(List.of(
                InventoryMovement.forCommandItem(papa, MovementType.SALE, BigDecimal.valueOf(-300), BigDecimal.valueOf(700), "Venta", 101, USER, NOW)));
        when(movements.findByCommandItem(101L, MovementType.SALE_REVERSAL)).thenReturn(List.of(
                InventoryMovement.forCommandItem(papa, MovementType.SALE_REVERSAL, BigDecimal.valueOf(300), BigDecimal.valueOf(1000), "Repo", 101, USER, NOW)));
        service.restore(101, USER, NOW);

        verify(movements, never()).saveAllAndFlush(any());
        assertThat(papa.getQuantityOnHand()).isEqualByComparingTo("700");
    }

    @Test
    void restoreWorksOnAnInactiveItem() {
        InventoryItem papa = item(1, "Papa", 0, false);
        when(movements.findByCommandItem(100L, MovementType.SALE)).thenReturn(List.of(
                InventoryMovement.forCommandItem(papa, MovementType.SALE, BigDecimal.valueOf(-300), BigDecimal.valueOf(0), "Venta", 100, USER, NOW)));
        when(movements.findByCommandItem(100L, MovementType.SALE_REVERSAL)).thenReturn(List.of());

        service.restore(100, USER, NOW);

        assertThat(papa.getQuantityOnHand()).isEqualByComparingTo("300");
    }
}
