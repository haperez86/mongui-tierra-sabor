package co.mongui.gestion.menu.application;

import java.time.Clock;
import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.menu.domain.Category;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.ProductKind;
import co.mongui.gestion.menu.infrastructure.CategoryRepository;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.options.application.ProductOptionService;
import co.mongui.gestion.shared.error.BusinessException;

/** Productos de la carta. Nunca se borran: se retiran (desactivan) y se pueden volver a poner en la carta. */
@Service
public class ProductService {

    public static final int MAX_NAME = 60;
    public static final int MAX_DESCRIPTION = 120;
    /** Tope de sanidad para el precio entero en COP. */
    public static final long MAX_PRICE = 100_000_000L;
    public static final String DUPLICATE = "Ya existe un producto con ese nombre.";
    public static final String NOT_FOUND = "El producto no existe.";
    public static final String CATEGORY_INVALID = "Selecciona una categoría activa.";

    private final ProductRepository products;
    private final CategoryRepository categories;
    private final ProductOptionService productOptions;
    private final Clock clock;

    public ProductService(ProductRepository products, CategoryRepository categories,
            ProductOptionService productOptions, Clock clock) {
        this.products = products;
        this.categories = categories;
        this.productOptions = productOptions;
        this.clock = clock;
    }

    /**
     * Productos en el orden de la carta (categoría, luego nombre).
     *
     * @param active      {@code null} todos, {@code true} solo activos, {@code false} solo inactivos
     * @param categoryId  {@code null} todas las categorías
     * @param visibleOnly solo productos activos de categorías activas (lo que ven los roles no administradores)
     */
    @Transactional(readOnly = true)
    public List<Product> list(Boolean active, Long categoryId, boolean visibleOnly) {
        return products.search(active != null, active != null && active, categoryId != null,
                categoryId == null ? 0L : categoryId, visibleOnly);
    }

    @Transactional
    public Product create(String name, String description, Long categoryId, Long price, ProductKind kind) {
        return create(name, description, categoryId, price, kind, null);
    }

    /** Crea el producto y le asigna los grupos de opciones (en orden); {@code null} = ninguno. */
    @Transactional
    public Product create(String name, String description, Long categoryId, Long price, ProductKind kind,
            List<Long> optionGroupIds) {
        String cleanName = cleanName(name);
        String cleanDescription = cleanDescription(description);
        long cleanPrice = checkPrice(price);
        ProductKind cleanKind = checkKind(kind);
        Category category = activeCategory(categoryId);
        if (products.existsByNameIgnoreCase(cleanName)) {
            throw duplicate();
        }
        Product saved = saveChecked(new Product(cleanName, cleanDescription, category, cleanPrice, cleanKind,
                clock.instant()));
        if (optionGroupIds != null) {
            productOptions.assign(saved.getId(), optionGroupIds);
        }
        return saved;
    }

    /**
     * Edita el producto. La categoría debe estar activa solo si se cambia: un producto retirado con su categoría
     * ya inactiva puede seguir editándose sin moverlo.
     */
    @Transactional
    public Product update(long id, String name, String description, Long categoryId, Long price, ProductKind kind) {
        return update(id, name, description, categoryId, price, kind, null);
    }

    /** Como {@link #update(long, String, String, Long, Long, ProductKind)}; {@code optionGroupIds} nulo no cambia las opciones. */
    @Transactional
    public Product update(long id, String name, String description, Long categoryId, Long price, ProductKind kind,
            List<Long> optionGroupIds) {
        Product product = find(id);
        String cleanName = cleanName(name);
        String cleanDescription = cleanDescription(description);
        long cleanPrice = checkPrice(price);
        ProductKind cleanKind = checkKind(kind);
        Category category = product.getCategory();
        if (categoryId == null) {
            throw BusinessException.rule(CATEGORY_INVALID);
        }
        if (!categoryId.equals(category.getId())) {
            category = activeCategory(categoryId);
        }
        if (products.existsByNameIgnoreCaseAndIdNot(cleanName, id)) {
            throw duplicate();
        }
        product.edit(cleanName, cleanDescription, category, cleanPrice, cleanKind);
        Product saved = saveChecked(product);
        if (optionGroupIds != null) {
            productOptions.assign(id, optionGroupIds);
        }
        return saved;
    }

    /** Retira de la carta ({@code false}) o vuelve a poner ({@code true}). */
    @Transactional
    public Product setActive(long id, boolean active) {
        Product product = find(id);
        product.setActive(active);
        return product;
    }

    @Transactional(readOnly = true)
    public Product find(long id) {
        return products.findDetailed(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    private Category activeCategory(Long categoryId) {
        if (categoryId == null) {
            throw BusinessException.rule(CATEGORY_INVALID);
        }
        return categories.findById(categoryId).filter(Category::isActive)
                .orElseThrow(() -> BusinessException.rule(CATEGORY_INVALID));
    }

    private Product saveChecked(Product product) {
        try {
            return products.saveAndFlush(product);
        } catch (DataIntegrityViolationException e) {
            throw duplicate();
        }
    }

    private static BusinessException duplicate() {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE", DUPLICATE);
    }

    private static String cleanName(String name) {
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty() || clean.length() > MAX_NAME) {
            throw BusinessException.rule("El nombre del producto es obligatorio (máximo " + MAX_NAME + " caracteres).");
        }
        return clean;
    }

    private static String cleanDescription(String description) {
        String clean = description == null ? "" : description.trim();
        if (clean.length() > MAX_DESCRIPTION) {
            throw BusinessException.rule("La descripción admite máximo " + MAX_DESCRIPTION + " caracteres.");
        }
        return clean.isEmpty() ? null : clean;
    }

    private static long checkPrice(Long price) {
        if (price == null || price < 1 || price > MAX_PRICE) {
            throw BusinessException.rule("El precio debe ser un entero en COP mayor que 0 y de máximo " + MAX_PRICE
                    + ".");
        }
        return price;
    }

    private static ProductKind checkKind(ProductKind kind) {
        if (kind == null) {
            throw BusinessException.rule("Selecciona el tipo de producto.");
        }
        return kind;
    }
}
