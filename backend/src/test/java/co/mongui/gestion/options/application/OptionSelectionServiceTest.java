package co.mongui.gestion.options.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.ItemType;
import co.mongui.gestion.inventory.domain.UnitType;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.options.application.OptionSelectionService.Chosen;
import co.mongui.gestion.options.application.OptionSelectionService.Request;
import co.mongui.gestion.options.domain.OptionChoice;
import co.mongui.gestion.options.domain.OptionGroup;
import co.mongui.gestion.options.domain.ProductOptionGroup;
import co.mongui.gestion.options.infrastructure.CommandItemOptionRepository;
import co.mongui.gestion.options.infrastructure.OptionChoiceRepository;
import co.mongui.gestion.options.infrastructure.OptionGroupRepository;
import co.mongui.gestion.options.infrastructure.ProductOptionGroupRepository;
import co.mongui.gestion.shared.error.BusinessException;

/** Validation of the options of a command line (no database): membership, counts, sold out, frozen price. */
class OptionSelectionServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-06T18:00:00Z");
    private static final long PRODUCT = 20L;

    private ProductOptionGroupRepository links;
    private OptionGroupRepository groups;
    private OptionChoiceRepository choices;
    private InventoryItemRepository items;
    private OptionSelectionService service;

    @BeforeEach
    void setUp() {
        links = mock(ProductOptionGroupRepository.class);
        groups = mock(OptionGroupRepository.class);
        choices = mock(OptionChoiceRepository.class);
        items = mock(InventoryItemRepository.class);
        service = new OptionSelectionService(links, groups, choices, items, mock(CommandItemOptionRepository.class));
    }

    private OptionGroup group(long id, String name, boolean required, boolean multiple, int min, int max) {
        OptionGroup g = new OptionGroup(name, required, multiple, min, max, 0, NOW);
        ReflectionTestUtils.setField(g, "id", id);
        return g;
    }

    private OptionChoice choice(long id, long groupId, String name, long extra, Long itemId) {
        OptionChoice c = new OptionChoice(groupId, name, extra, 0, itemId, BigDecimal.ONE);
        ReflectionTestUtils.setField(c, "id", id);
        return c;
    }

    private void world(List<OptionGroup> assigned, List<OptionChoice> all, InventoryItem... stock) {
        List<ProductOptionGroup> list = new java.util.ArrayList<>();
        for (int i = 0; i < assigned.size(); i++) {
            list.add(new ProductOptionGroup(PRODUCT, assigned.get(i).getId(), i));
        }
        when(links.findByProductIdInOrderByProductIdAscSortOrderAscGroupIdAsc(any())).thenReturn(list);
        when(groups.findAllById(any())).thenReturn(assigned);
        when(choices.findByGroupIdInOrderBySortOrderAscIdAsc(any())).thenReturn(all);
        when(items.findAllById(any())).thenReturn(List.of(stock));
    }

    private InventoryItem item(long id, long onHand, boolean active) {
        InventoryItem item = new InventoryItem("Artículo " + id, ItemType.INGREDIENT, UnitType.UNIT, "u", null, NOW);
        ReflectionTestUtils.setField(item, "id", id);
        ReflectionTestUtils.setField(item, "quantityOnHand", BigDecimal.valueOf(onHand).setScale(3));
        item.setActive(active);
        return item;
    }

    private static String code(BusinessException e) {
        return (String) e.getProperties().get("code");
    }

    private BusinessException failure(List<Long> ids) {
        assertThatThrownBy(() -> service.resolve(List.of(new Request(PRODUCT, ids)))).isInstanceOf(BusinessException.class);
        try {
            service.resolve(List.of(new Request(PRODUCT, ids)));
            throw new AssertionError("expected a failure");
        } catch (BusinessException e) {
            return e;
        }
    }

    @Test
    @DisplayName("Una opción de un grupo obligatorio se acepta y suma su recargo al precio congelado")
    void validSelectionFreezesNamesAndSurcharge() {
        world(List.of(group(1, "Marca", true, false, 1, 1)), List.of(choice(10, 1, "Águila", 0, null),
                choice(11, 1, "Club Colombia", 500, null)));

        List<Chosen> chosen = service.resolve(List.of(new Request(PRODUCT, List.of(11L)))).getFirst();

        assertThat(chosen).singleElement().satisfies(c -> {
            assertThat(c.groupName()).isEqualTo("Marca");
            assertThat(c.name()).isEqualTo("Club Colombia");
            assertThat(c.extraPrice()).isEqualTo(500);
        });
        assertThat(OptionSelectionService.surcharge(chosen)).isEqualTo(500);
    }

    @Test
    @DisplayName("Producto sin grupos: sin opciones es válido; con una opción cualquiera es OPTION_INVALID")
    void productWithoutGroups() {
        world(List.of(), List.of());
        assertThat(service.resolve(List.of(new Request(PRODUCT, null))).getFirst()).isEmpty();
        assertThat(code(failure(List.of(10L)))).isEqualTo("OPTION_INVALID");
    }

    @Test
    @DisplayName("Grupo obligatorio sin elegir: 422 OPTION_REQUIRED con el nombre del grupo")
    void requiredGroupMissing() {
        world(List.of(group(1, "Sabor", true, false, 1, 1)), List.of(choice(10, 1, "Manzana", 0, null)));
        BusinessException e = failure(List.of());
        assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
        assertThat(code(e)).isEqualTo("OPTION_REQUIRED");
        assertThat(e.getProperties()).containsEntry("groupName", "Sabor");
    }

    @Test
    @DisplayName("Grupo opcional sin elegir es válido")
    void optionalGroupMayBeEmpty() {
        world(List.of(group(1, "Extras", false, true, 0, 2)), List.of(choice(10, 1, "Queso", 1000, null)));
        assertThat(service.resolve(List.of(new Request(PRODUCT, List.of()))).getFirst()).isEmpty();
    }

    @Test
    @DisplayName("Dos opciones en un grupo de una sola: OPTION_INVALID; duplicada: OPTION_INVALID")
    void tooManyAndDuplicates() {
        world(List.of(group(1, "Sabor", true, false, 1, 1)),
                List.of(choice(10, 1, "Manzana", 0, null), choice(11, 1, "Uva", 0, null)));
        assertThat(code(failure(List.of(10L, 11L)))).isEqualTo("OPTION_INVALID");
        assertThat(code(failure(List.of(10L, 10L)))).isEqualTo("OPTION_INVALID");
    }

    @Test
    @DisplayName("Múltiple con mínimo y máximo: dentro del rango se acepta; fuera, OPTION_INVALID u OPTION_REQUIRED")
    void multipleRange() {
        world(List.of(group(1, "Adiciones", true, true, 2, 3)), List.of(choice(10, 1, "A", 0, null),
                choice(11, 1, "B", 0, null), choice(12, 1, "C", 0, null), choice(13, 1, "D", 0, null)));
        assertThat(service.resolve(List.of(new Request(PRODUCT, List.of(10L, 11L)))).getFirst()).hasSize(2);
        assertThat(code(failure(List.of(10L)))).isEqualTo("OPTION_REQUIRED");
        assertThat(code(failure(List.of(10L, 11L, 12L, 13L)))).isEqualTo("OPTION_INVALID");
        assertThat(code(failure(List.of()))).isEqualTo("OPTION_REQUIRED");
    }

    @Test
    @DisplayName("Opción de otro producto, inexistente, inactiva o de un grupo inactivo: OPTION_INVALID")
    void foreignInactiveOrUnknown() {
        OptionChoice inactive = choice(11, 1, "Vieja", 0, null);
        inactive.setActive(false);
        world(List.of(group(1, "Sabor", false, false, 1, 1)), List.of(choice(10, 1, "Manzana", 0, null), inactive));
        assertThat(code(failure(List.of(99L)))).isEqualTo("OPTION_INVALID");
        assertThat(code(failure(List.of(11L)))).isEqualTo("OPTION_INVALID");

        OptionGroup off = group(2, "Apagado", false, false, 1, 1);
        off.setActive(false);
        world(List.of(off), List.of(choice(20, 2, "Algo", 0, null)));
        assertThat(code(failure(List.of(20L)))).isEqualTo("OPTION_INVALID");
    }

    @Test
    @DisplayName("Opción agotada a mano o con inventario ligado sin existencias: 409 OPTION_SOLD_OUT")
    void soldOut() {
        OptionChoice manual = choice(10, 1, "Uva", 0, null);
        manual.setAvailable(false);
        OptionChoice linked = choice(11, 1, "Naranja", 0, 5L);
        OptionChoice stocked = choice(12, 1, "Manzana", 0, 6L);
        world(List.of(group(1, "Sabor", true, false, 1, 1)), List.of(manual, linked, stocked), item(5, 0, true),
                item(6, 4, true));
        BusinessException e = failure(List.of(10L));
        assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(code(e)).isEqualTo("OPTION_SOLD_OUT");
        assertThat(code(failure(List.of(11L)))).isEqualTo("OPTION_SOLD_OUT");
        assertThat(service.resolve(List.of(new Request(PRODUCT, List.of(12L)))).getFirst()).singleElement()
                .satisfies(c -> assertThat(c.inventoryItemId()).isEqualTo(6L));
    }

    @Test
    @DisplayName("Un grupo sin opciones activas no se puede satisfacer y no bloquea el pedido")
    void groupWithoutActiveChoicesIsSkipped() {
        OptionChoice inactive = choice(10, 1, "Vieja", 0, null);
        inactive.setActive(false);
        world(List.of(group(1, "Sabor", true, false, 1, 1)), List.of(inactive));
        assertThat(service.resolve(List.of(new Request(PRODUCT, List.of()))).getFirst()).isEmpty();
    }

    @Test
    @DisplayName("Dos líneas del mismo producto con opciones distintas se resuelven por separado")
    void sameProductDifferentOptionsPerLine() {
        world(List.of(group(1, "Sabor", true, false, 1, 1)),
                List.of(choice(10, 1, "Coca-Cola", 0, null), choice(11, 1, "Manzana", 0, null)));
        var result = service.resolve(List.of(new Request(PRODUCT, List.of(10L)), new Request(PRODUCT, List.of(11L))));
        assertThat(result.get(0)).extracting(Chosen::name).containsExactly("Coca-Cola");
        assertThat(result.get(1)).extracting(Chosen::name).containsExactly("Manzana");
    }
}
