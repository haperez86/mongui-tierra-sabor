package co.mongui.gestion.costing.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.costing.application.CostQueries.PurchaseCost;
import co.mongui.gestion.costing.application.CostingService.Filter;
import co.mongui.gestion.costing.application.CostingService.ProductCost;
import co.mongui.gestion.costing.application.CostingService.SortKey;
import co.mongui.gestion.costing.application.CostingService.Status;
import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.RecipeLine;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
import co.mongui.gestion.menu.domain.Category;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.ProductKind;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/** Costo teórico y margen estimado, sin base de datos: los repositorios y la consulta de compras son dobles. */
class CostingServiceTest {

    private static final Instant T = Instant.parse("2026-12-07T15:00:00Z");
    private static final Category CATEGORY = new Category("Platos", null, 1, T);

    private ProductRepository products;
    private RecipeLineRepository recipes;
    private InventoryItemRepository items;
    private CostQueries queries;
    private CostingService service;

    private final List<Product> menu = new ArrayList<>();
    private final Map<Long, List<RecipeLine>> recipeOf = new HashMap<>();
    private final Map<Long, InventoryItem> catalog = new HashMap<>();
    private final Map<Long, PurchaseCost> purchases = new HashMap<>();

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        products = mock(ProductRepository.class);
        recipes = mock(RecipeLineRepository.class);
        items = mock(InventoryItemRepository.class);
        queries = mock(CostQueries.class);
        when(products.search(anyBoolean(), anyBoolean(), anyBoolean(), anyLong(), anyBoolean())).thenAnswer(i -> List.copyOf(menu));
        when(products.findDetailed(anyLong())).thenAnswer(i -> menu.stream().filter(p -> p.getId().equals(i.getArgument(0))).findFirst());
        when(recipes.findByProducts(any())).thenAnswer(i -> {
            Set<Long> ids = Set.copyOf((java.util.Collection<Long>) i.getArgument(0));
            return recipeOf.entrySet().stream().filter(e -> ids.contains(e.getKey())).flatMap(e -> e.getValue().stream()).toList();
        });
        when(items.findAllById(any())).thenAnswer(i -> {
            Set<Long> ids = Set.copyOf((java.util.Collection<Long>) i.getArgument(0));
            return catalog.values().stream().filter(it -> ids.contains(it.getId())).toList();
        });
        when(queries.lastReceivedCosts()).thenAnswer(i -> Map.copyOf(purchases));
        service = new CostingService(products, recipes, items, queries);

        // Catalog: flour (g), oil (ml), egg (unit), salt (g, never bought)
        item(10, "Harina", UnitType.GRAM, "g");
        item(11, "Aceite", UnitType.MILLILITER, "ml");
        item(12, "Huevo", UnitType.UNIT, "unidad");
        item(13, "Sal", UnitType.GRAM, "g");
    }

    private void item(long id, String name, UnitType type, String unit) {
        InventoryItem it = new InventoryItem(name, ItemType.INGREDIENT, type, unit, null, T);
        ReflectionTestUtils.setField(it, "id", id);
        catalog.put(id, it);
    }

    /** Última compra recibida del artículo: {@code quantity} unidades compradas a {@code unitCost}, que sumaron {@code base} unidades base. */
    private void bought(long itemId, long purchaseId, String quantity, long unitCost, long base) {
        purchases.put(itemId, new PurchaseCost(itemId, purchaseId, T, unitCost, new BigDecimal(quantity), base));
    }

    private Product product(long id, String name, long price) {
        Product p = new Product(name, null, CATEGORY, price, ProductKind.DISH, T);
        ReflectionTestUtils.setField(p, "id", id);
        menu.add(p);
        return p;
    }

    private Product recipe(long id, String name, long price, long... itemAndQuantity) {
        Product p = product(id, name, price);
        p.useRecipe();
        List<RecipeLine> lines = new ArrayList<>();
        for (int i = 0; i < itemAndQuantity.length; i += 2) {
            lines.add(new RecipeLine(id, itemAndQuantity[i], BigDecimal.valueOf(itemAndQuantity[i + 1]), i / 2));
        }
        recipeOf.put(id, lines);
        return p;
    }

    private ProductCost cost(long productId) {
        return service.get(productId);
    }

    private static BigDecimal d(String v) {
        return new BigDecimal(v);
    }

    @Test
    @DisplayName("kg -> g: 12 kg a $3.000 el kg suman 12.000 g, así que cada gramo cuesta $3")
    void kilogramsToGrams() {
        bought(10, 1, "12", 3000, 12000);
        recipe(1, "Pan", 8000, 10, 200);
        ProductCost c = cost(1);
        assertThat(c.ingredients().get(0).unitCost()).isEqualByComparingTo("3");
        assertThat(c.cost()).isEqualByComparingTo("600.00");
        assertThat(c.status()).isEqualTo(Status.COMPLETE);
    }

    @Test
    @DisplayName("l -> ml: 2 l a $9.000 el litro suman 2.000 ml: $9 por ml")
    void litersToMilliliters() {
        bought(11, 2, "2", 9000, 2000);
        recipe(1, "Frito", 5000, 11, 30);
        assertThat(cost(1).cost()).isEqualByComparingTo("270.00");
    }

    @Test
    @DisplayName("fracciones sin redondeo prematuro: $4.001 por litro = $4,001 por ml; 25 ml cuestan $100,03")
    void noPrematureRounding() {
        bought(11, 2, "1", 4001, 1000);
        recipe(1, "Salsa", 5000, 11, 25);
        ProductCost c = cost(1);
        assertThat(c.ingredients().get(0).unitCost()).isEqualByComparingTo("4.0010");
        assertThat(c.cost()).isEqualByComparingTo("100.03"); // 100,025 -> 100,03
        assertThat(c.margin()).isEqualByComparingTo("4899.98"); // 5000 - 100,025 = 4899,975
    }

    @Test
    @DisplayName("una presentación comprada por bulto (50 kg a $120.000): 3 bultos suman 150.000 g, cada gramo $2,40")
    void presentationPurchase() {
        bought(10, 3, "3", 120000, 150000);
        recipe(1, "Pan", 8000, 10, 100);
        assertThat(cost(1).cost()).isEqualByComparingTo("240.00");
    }

    @Test
    @DisplayName("receta con varios ingredientes: suma, margen bruto y margen porcentual")
    void multiIngredientRecipe() {
        bought(10, 1, "10", 3400, 10000); // $3,4 por g
        bought(11, 2, "1", 9000, 1000); // $9 por ml
        recipe(1, "Arepa", 8000, 10, 200, 11, 30);
        ProductCost c = cost(1);
        assertThat(c.status()).isEqualTo(Status.COMPLETE);
        assertThat(c.cost()).isEqualByComparingTo("950.00");
        assertThat(c.margin()).isEqualByComparingTo("7050.00");
        assertThat(c.marginPercent()).isEqualByComparingTo("88.13"); // 7050 / 8000
        assertThat(c.ingredients()).extracting(CostingService.Ingredient::lineCost).usingComparatorForType(BigDecimal::compareTo, BigDecimal.class)
                .containsExactly(d("680.00"), d("270.00"));
        assertThat(c.ingredients()).allMatch(CostingService.Ingredient::hasCost);
    }

    @Test
    @DisplayName("el último costo manda: la compra más reciente reemplaza a las anteriores (el query devuelve una por artículo)")
    void lastPurchaseWins() {
        bought(10, 1, "12", 3000, 12000);
        recipe(1, "Pan", 8000, 10, 100);
        assertThat(cost(1).cost()).isEqualByComparingTo("300.00");
        bought(10, 7, "10", 3400, 10000); // una compra posterior más cara
        ProductCost c = cost(1);
        assertThat(c.cost()).isEqualByComparingTo("340.00");
        assertThat(c.ingredients().get(0).purchaseId()).isEqualTo(7L);
    }

    @Test
    @DisplayName("receta incompleta: costo mínimo parcial, sin margen, y se nombra el insumo sin costo")
    void incompleteRecipe() {
        bought(10, 1, "10", 3400, 10000);
        recipe(1, "Arepa", 8000, 10, 200, 13, 5); // la sal nunca se compró
        ProductCost c = cost(1);
        assertThat(c.status()).isEqualTo(Status.INCOMPLETE);
        assertThat(c.cost()).isEqualByComparingTo("680.00");
        assertThat(c.margin()).isNull();
        assertThat(c.marginPercent()).isNull();
        assertThat(c.missingCount()).isEqualTo(1);
        var sal = c.ingredients().get(1);
        assertThat(sal.itemName()).isEqualTo("Sal");
        assertThat(sal.hasCost()).isFalse();
        assertThat(sal.unitCost()).isNull();
        assertThat(sal.lineCost()).isNull();
    }

    @Test
    @DisplayName("todos los insumos sin compras: costo mínimo 0, incompleto, sin margen (no se inventa costo)")
    void ingredientWithoutPurchases() {
        recipe(1, "Sal sola", 3000, 13, 5);
        ProductCost c = cost(1);
        assertThat(c.status()).isEqualTo(Status.INCOMPLETE);
        assertThat(c.cost()).isEqualByComparingTo("0");
        assertThat(c.margin()).isNull();
    }

    @Test
    @DisplayName("producto ITEM: unidades por venta por el costo del artículo")
    void itemProduct() {
        bought(12, 4, "30", 600, 30); // $600 por huevo
        Product p = product(1, "Huevo cocido", 2500);
        p.linkInventory(12, 2);
        ProductCost c = cost(1);
        assertThat(c.status()).isEqualTo(Status.COMPLETE);
        assertThat(c.cost()).isEqualByComparingTo("1200.00");
        assertThat(c.margin()).isEqualByComparingTo("1300.00");
        assertThat(c.marginPercent()).isEqualByComparingTo("52.00");
        assertThat(c.ingredients()).hasSize(1);
        assertThat(c.ingredients().get(0).quantity()).isEqualByComparingTo("2");
    }

    @Test
    @DisplayName("producto ITEM cuyo artículo nunca se compró: incompleto, sin margen")
    void itemProductWithoutPurchases() {
        Product p = product(1, "Huevo cocido", 2500);
        p.linkInventory(12, 1);
        ProductCost c = cost(1);
        assertThat(c.status()).isEqualTo(Status.INCOMPLETE);
        assertThat(c.margin()).isNull();
    }

    @Test
    @DisplayName("producto NONE: NOT_TRACKED, sin costo ni margen; y sin receta en modo receta: NO_RECIPE")
    void notTrackedAndNoRecipe() {
        product(1, "Tinto", 2000);
        recipe(2, "Receta vacía", 5000); // modo receta sin líneas
        ProductCost none = cost(1);
        assertThat(none.status()).isEqualTo(Status.NOT_TRACKED);
        assertThat(none.cost()).isNull();
        assertThat(none.margin()).isNull();
        assertThat(none.ingredients()).isEmpty();
        ProductCost empty = cost(2);
        assertThat(empty.status()).isEqualTo(Status.NO_RECIPE);
        assertThat(empty.cost()).isNull();
    }

    @Test
    @DisplayName("no consulta compras si ningún producto usa inventario")
    void noPurchaseQueryWithoutInventory() {
        product(1, "Tinto", 2000);
        cost(1);
        verify(queries, never()).lastReceivedCosts();
    }

    @Test
    @DisplayName("costo mayor que el precio: margen negativo, es un dato y no un error")
    void negativeMargin() {
        bought(10, 1, "1", 9000, 1000);
        recipe(1, "Caro", 5000, 10, 1000);
        ProductCost c = cost(1);
        assertThat(c.margin()).isEqualByComparingTo("-4000.00");
        assertThat(c.marginPercent()).isEqualByComparingTo("-80.00");
    }

    @Test
    @DisplayName("el detalle de un producto inexistente es 404")
    void unknownProduct() {
        assertThatThrownBy(() -> service.get(99)).isInstanceOf(BusinessException.class)
                .hasMessageContaining("no existe");
    }

    @Test
    @DisplayName("solo lectura: el servicio no escribe en ningún repositorio")
    void readOnly() {
        bought(10, 1, "10", 3400, 10000);
        recipe(1, "Arepa", 8000, 10, 200);
        service.list(new Filter(null, null, null), SortKey.NAME, false, 0, 20);
        verify(products, never()).save(any());
        verify(recipes, never()).save(any());
        verify(items, never()).save(any());
    }

    private void catalogOfFour() {
        bought(10, 1, "10", 3400, 10000);
        bought(11, 2, "1", 9000, 1000);
        recipe(1, "Arepa", 8000, 10, 200, 11, 30); // margen 7050, 88,13 %
        recipe(2, "Buñuelo", 3000, 10, 300); // costo 1020, margen 1980, 66 %
        recipe(3, "Incompleto", 4000, 13, 5);
        product(4, "Tinto", 2000); // NOT_TRACKED
    }

    @Test
    @DisplayName("ordena por margen (descendente y ascendente) con los que no tienen margen siempre al final")
    void sortsByMargin() {
        catalogOfFour();
        var desc = service.list(new Filter(null, null, null), SortKey.MARGIN, true, 0, 20).getContent();
        assertThat(desc).extracting(ProductCost::productId).containsExactly(1L, 2L, 3L, 4L);
        var asc = service.list(new Filter(null, null, null), SortKey.MARGIN, false, 0, 20).getContent();
        assertThat(asc).extracting(ProductCost::productId).containsExactly(2L, 1L, 3L, 4L);
        var pct = service.list(new Filter(null, null, null), SortKey.MARGIN_PERCENT, true, 0, 20).getContent();
        assertThat(pct).extracting(ProductCost::productId).containsExactly(1L, 2L, 3L, 4L);
    }

    @Test
    @DisplayName("filtra por estado, por texto y por activo")
    void filters() {
        catalogOfFour();
        assertThat(service.list(new Filter(null, Status.INCOMPLETE, null), SortKey.NAME, false, 0, 20).getContent())
                .extracting(ProductCost::productId).containsExactly(3L);
        assertThat(service.list(new Filter(" are ", null, null), SortKey.NAME, false, 0, 20).getContent())
                .extracting(ProductCost::productId).containsExactly(1L);
        assertThat(service.list(new Filter(null, null, false), SortKey.NAME, false, 0, 20).getTotalElements()).isZero();
        assertThat(service.list(new Filter(null, Status.NOT_TRACKED, true), SortKey.NAME, false, 0, 20).getContent())
                .extracting(ProductCost::productId).containsExactly(4L);
    }

    @Test
    @DisplayName("pagina en el servidor: total, páginas y contenido de cada página; tamaño máximo 100")
    void paginates() {
        for (long i = 1; i <= 25; i++) {
            product(i, String.format("Plato %02d", i), 1000);
        }
        var first = service.list(new Filter(null, null, null), SortKey.NAME, false, 0, 10);
        assertThat(first.getTotalElements()).isEqualTo(25);
        assertThat(first.getTotalPages()).isEqualTo(3);
        assertThat(first.getContent()).hasSize(10);
        var last = service.list(new Filter(null, null, null), SortKey.NAME, false, 2, 10);
        assertThat(last.getContent()).extracting(ProductCost::name).containsExactly("Plato 21", "Plato 22", "Plato 23", "Plato 24", "Plato 25");
        assertThat(service.list(new Filter(null, null, null), SortKey.NAME, false, 5, 10).getContent()).isEmpty();
        assertThat(service.list(new Filter(null, null, null), SortKey.NAME, false, 0, 1000).getSize()).isEqualTo(100);
    }

    @Test
    @DisplayName("rechaza página o tamaño inválidos y búsquedas demasiado largas")
    void validates() {
        assertThatThrownBy(() -> service.list(new Filter(null, null, null), SortKey.NAME, false, -1, 10)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list(new Filter(null, null, null), SortKey.NAME, false, 0, 0)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list(new Filter("x".repeat(61), null, null), SortKey.NAME, false, 0, 10)).isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("PurchaseCost: costo por unidad base = unit_cost * quantity / base_quantity, sin redondear")
    void costPerBase() {
        assertThat(new PurchaseCost(1, 1, T, 3000, d("12"), 12000).costPerBase()).isEqualByComparingTo("3");
        assertThat(new PurchaseCost(1, 1, T, 1000, d("1"), 3).costPerBase().toPlainString()).startsWith("333.3333333333");
        assertThat(new PurchaseCost(1, 1, T, 4001, d("4.5"), 4500).costPerBase()).isEqualByComparingTo("4.0010");
    }
}
