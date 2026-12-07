package co.mongui.gestion.purchasing.application;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import co.mongui.gestion.shared.error.BusinessException;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Predicate;

/** Piezas comunes de las búsquedas paginadas de proveedores y compras. */
final class Searching {

    static final int MAX_PAGE_SIZE = 100;
    static final int MAX_QUERY = 60;

    private Searching() {
    }

    static PageRequest page(int page, int size, Sort sort) {
        if (page < 0 || size < 1) {
            throw BusinessException.rule("La página o su tamaño no son válidos.");
        }
        return PageRequest.of(page, Math.min(size, MAX_PAGE_SIZE), sort);
    }

    /** Texto de búsqueda recortado; nulo si viene vacío. */
    static String query(String q) {
        String trimmed = q == null ? "" : q.trim();
        if (trimmed.length() > MAX_QUERY) {
            throw BusinessException.rule("La búsqueda admite máximo " + MAX_QUERY + " caracteres.");
        }
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** {@code lower(expr) like %q%}, sin que los comodines del usuario (% y _) hagan de comodín. */
    static Predicate contains(CriteriaBuilder cb, Expression<String> expr, String q) {
        String escaped = q.toLowerCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return cb.like(cb.lower(expr), "%" + escaped + "%", '\\');
    }
}
