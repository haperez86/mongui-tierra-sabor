package co.mongui.gestion.menu.application;

import java.time.Clock;
import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.menu.domain.Category;
import co.mongui.gestion.menu.infrastructure.CategoryRepository;
import co.mongui.gestion.shared.error.BusinessException;

/** Categorías de la carta: alta, edición, activación, orden y borrado (solo si no tienen productos). */
@Service
public class CategoryService {

    public static final int MAX_NAME = 40;
    public static final int MAX_DESCRIPTION = 120;
    public static final String DUPLICATE = "Ya existe una categoría con ese nombre.";
    public static final String IN_USE = "No se puede borrar: la categoría tiene productos. Desactívala en su lugar.";
    public static final String NOT_FOUND = "La categoría no existe.";

    /** Dirección de un movimiento en el orden de la carta. */
    public enum Direction {
        UP, DOWN
    }

    private final CategoryRepository categories;
    private final Clock clock;

    public CategoryService(CategoryRepository categories, Clock clock) {
        this.categories = categories;
        this.clock = clock;
    }

    /**
     * Categorías en el orden de la carta.
     *
     * @param active {@code null} todas, {@code true} solo activas, {@code false} solo inactivas
     */
    @Transactional(readOnly = true)
    public List<Category> list(Boolean active) {
        if (active == null) {
            return categories.findAllOrdered();
        }
        return active ? categories.findActiveOrdered() : categories.findInactiveOrdered();
    }

    @Transactional
    public Category create(String name, String description) {
        String cleanName = cleanName(name);
        String cleanDescription = cleanDescription(description);
        if (categories.existsByNameIgnoreCase(cleanName)) {
            throw duplicate();
        }
        Category category = new Category(cleanName, cleanDescription, categories.maxPosition() + 1, clock.instant());
        return saveChecked(category);
    }

    @Transactional
    public Category update(long id, String name, String description) {
        Category category = find(id);
        String cleanName = cleanName(name);
        String cleanDescription = cleanDescription(description);
        if (categories.existsByNameIgnoreCaseAndIdNot(cleanName, id)) {
            throw duplicate();
        }
        category.rename(cleanName, cleanDescription);
        return saveChecked(category);
    }

    @Transactional
    public Category setActive(long id, boolean active) {
        Category category = find(id);
        category.setActive(active);
        return category;
    }

    /** Borra la categoría solo si no tiene productos; si no, 409 {@code IN_USE}. */
    @Transactional
    public void delete(long id) {
        Category category = find(id);
        if (categories.hasProducts(id)) {
            throw BusinessException.coded(HttpStatus.CONFLICT, "IN_USE", IN_USE);
        }
        categories.delete(category);
    }

    /**
     * Mueve la categoría una posición. Bloquea todas las filas, renumera 0..n-1 (el orden puede tener huecos o
     * empates) e intercambia con la vecina; en los extremos no cambia nada.
     */
    @Transactional
    public List<Category> move(long id, Direction direction) {
        List<Category> ordered = categories.lockAllOrdered();
        int index = -1;
        for (int i = 0; i < ordered.size(); i++) {
            ordered.get(i).setPosition(i);
            if (ordered.get(i).getId() == id) {
                index = i;
            }
        }
        if (index < 0) {
            throw BusinessException.notFound(NOT_FOUND);
        }
        int target = direction == Direction.UP ? index - 1 : index + 1;
        if (target >= 0 && target < ordered.size()) {
            ordered.get(index).setPosition(target);
            ordered.get(target).setPosition(index);
        }
        return ordered.stream()
                .sorted(java.util.Comparator.comparingInt(Category::getPosition))
                .toList();
    }

    @Transactional(readOnly = true)
    public Category find(long id) {
        return categories.findById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    private Category saveChecked(Category category) {
        try {
            return categories.saveAndFlush(category);
        } catch (DataIntegrityViolationException e) {
            // Dos altas simultáneas con el mismo nombre: ganó el índice único.
            throw duplicate();
        }
    }

    private static BusinessException duplicate() {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE", DUPLICATE);
    }

    private static String cleanName(String name) {
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty() || clean.length() > MAX_NAME) {
            throw BusinessException.rule("El nombre de la categoría es obligatorio (máximo " + MAX_NAME
                    + " caracteres).");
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
}
