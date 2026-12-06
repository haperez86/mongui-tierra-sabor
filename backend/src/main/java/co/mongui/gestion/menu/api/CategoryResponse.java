package co.mongui.gestion.menu.api;

import co.mongui.gestion.menu.domain.Category;

public record CategoryResponse(Long id, String name, String description, int position, boolean active) {

    public static CategoryResponse from(Category category) {
        return new CategoryResponse(category.getId(), category.getName(), category.getDescription(),
                category.getPosition(), category.isActive());
    }
}
