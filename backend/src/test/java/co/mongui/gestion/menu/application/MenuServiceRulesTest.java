package co.mongui.gestion.menu.application;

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
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.menu.domain.Category;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.ProductKind;
import co.mongui.gestion.menu.infrastructure.CategoryRepository;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/** Reglas del menú sin base de datos: normalización, límites y errores con código. */
class MenuServiceRulesTest {

    private final CategoryRepository categories = mock(CategoryRepository.class);
    private final ProductRepository products = mock(ProductRepository.class);
    private final Clock clock = Clock.fixed(Instant.EPOCH, ZoneOffset.UTC);
    private CategoryService categoryService;
    private ProductService productService;

    @BeforeEach
    void setUp() {
        categoryService = new CategoryService(categories, clock);
        productService = new ProductService(products, categories, mock(co.mongui.gestion.options.application.ProductOptionService.class), clock);
        when(categories.saveAndFlush(any(Category.class))).thenAnswer(i -> i.getArgument(0));
        when(products.saveAndFlush(any(Product.class))).thenAnswer(i -> i.getArgument(0));
        when(categories.maxPosition()).thenReturn(-1);
    }

    private static void assertCoded(Throwable error, HttpStatus status, String code) {
        assertThat(error).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(status);
            assertThat(e.getProperties()).containsEntry("code", code);
        });
    }

    @Test
    @DisplayName("categoría: el nombre se recorta, la descripción vacía queda nula y la primera posición es 0")
    void categoryNormalization() {
        Category created = categoryService.create("  Entradas  ", "   ");

        assertThat(created.getName()).isEqualTo("Entradas");
        assertThat(created.getDescription()).isNull();
        assertThat(created.getPosition()).isZero();
        assertThat(created.isActive()).isTrue();
    }

    @Test
    @DisplayName("categoría: nombre vacío o de más de 40, y descripción de más de 120 → 422 sin guardar")
    void categoryLimits() {
        assertThatThrownBy(() -> categoryService.create("  ", null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> categoryService.create("n".repeat(41), null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> categoryService.create("Ok", "d".repeat(121)))
                .isInstanceOf(BusinessException.class);
        verify(categories, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("categoría duplicada → 409 DUPLICATE; borrar con productos → 409 IN_USE y no se borra")
    void categoryConflicts() {
        when(categories.existsByNameIgnoreCase("Bebidas")).thenReturn(true);
        assertThatThrownBy(() -> categoryService.create("Bebidas", null))
                .satisfies(e -> assertCoded(e, HttpStatus.CONFLICT, "DUPLICATE"));

        Category existing = new Category("Platos", null, 0, Instant.EPOCH);
        when(categories.findById(7L)).thenReturn(Optional.of(existing));
        when(categories.hasProducts(7L)).thenReturn(true);
        assertThatThrownBy(() -> categoryService.delete(7L))
                .satisfies(e -> assertCoded(e, HttpStatus.CONFLICT, "IN_USE"));
        verify(categories, never()).delete(any());
    }

    @Test
    @DisplayName("producto: el precio debe ser entero entre 1 y el tope; el tipo es obligatorio")
    void productLimits() {
        Category active = new Category("Platos", null, 0, Instant.EPOCH);
        when(categories.findById(1L)).thenReturn(Optional.of(active));

        for (Long badPrice : new Long[] {null, 0L, -1L, ProductService.MAX_PRICE + 1}) {
            assertThatThrownBy(() -> productService.create("Plato", null, 1L, badPrice, ProductKind.DISH))
                    .isInstanceOf(BusinessException.class);
        }
        assertThatThrownBy(() -> productService.create("Plato", null, 1L, 1000L, null))
                .isInstanceOf(BusinessException.class);
        verify(products, never()).saveAndFlush(any());

        Product ok = productService.create("  Plato ", "", 1L, ProductService.MAX_PRICE, ProductKind.DIRECT);
        assertThat(ok.getName()).isEqualTo("Plato");
        assertThat(ok.getDescription()).isNull();
        assertThat(ok.getPrice()).isEqualTo(ProductService.MAX_PRICE);
    }

    @Test
    @DisplayName("producto: categoría inactiva o inexistente → 422; nombre repetido → 409 DUPLICATE")
    void productRules() {
        Category inactive = new Category("Apagada", null, 0, Instant.EPOCH);
        inactive.setActive(false);
        when(categories.findById(2L)).thenReturn(Optional.of(inactive));

        assertThatThrownBy(() -> productService.create("Plato", null, 2L, 1000L, ProductKind.DISH))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT));
        assertThatThrownBy(() -> productService.create("Plato", null, 99L, 1000L, ProductKind.DISH))
                .isInstanceOf(BusinessException.class);

        when(categories.findById(1L)).thenReturn(Optional.of(new Category("Platos", null, 0, Instant.EPOCH)));
        when(products.existsByNameIgnoreCase("Plato")).thenReturn(true);
        assertThatThrownBy(() -> productService.create("Plato", null, 1L, 1000L, ProductKind.DISH))
                .satisfies(e -> assertCoded(e, HttpStatus.CONFLICT, "DUPLICATE"));
    }
}
