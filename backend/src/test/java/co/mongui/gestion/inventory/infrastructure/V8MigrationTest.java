package co.mongui.gestion.inventory.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ClassPathResource;

import co.mongui.gestion.support.IntegrationTest;

/**
 * V8 sobre datos reales de V7: corre V1 a V7 en un esquema aislado de la base de pruebas, carga productos vinculados
 * y sin vincular, artículos y movimientos, aplica V8 y comprueba que completa las filas sin perder ni reescribir
 * nada y que las nuevas restricciones se cumplen. No toca las tablas reales ni ninguna otra base.
 */
class V8MigrationTest extends IntegrationTest {

    private static final String SCHEMA = "mig_v8_test";

    @Autowired
    private Environment env;

    private static String script(String file) throws Exception {
        return new ClassPathResource("db/migration/" + file).getContentAsString(StandardCharsets.UTF_8);
    }

    private static String scalar(Statement st, String sql) throws SQLException {
        try (ResultSet rs = st.executeQuery(sql)) {
            rs.next();
            return rs.getString(1);
        }
    }

    private static List<String> column(Statement st, String sql) throws SQLException {
        List<String> values = new ArrayList<>();
        try (ResultSet rs = st.executeQuery(sql)) {
            while (rs.next()) {
                values.add(rs.getString(1));
            }
        }
        return values;
    }

    @Test
    @DisplayName("S14 V8 completa modo, motivo y mínimo desde los datos de V7, sin perder filas y sin reescribir el historial")
    void v8BackfillsV7DataWithoutLosingAnything() throws Exception {
        try (Connection connection = DriverManager.getConnection(env.getProperty("spring.datasource.url"),
                env.getProperty("spring.datasource.username"), env.getProperty("spring.datasource.password"));
                Statement st = connection.createStatement()) {
            st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            st.execute("CREATE SCHEMA " + SCHEMA);
            try {
                st.execute("SET search_path TO " + SCHEMA);
                for (String file : List.of("V1__create_app_user.sql", "V2__create_idempotency_key.sql",
                        "V3__create_category.sql", "V4__create_product.sql", "V5__create_dining_table.sql",
                        "V6__create_inventory.sql", "V7__inventory_master_catalog.sql")) {
                    st.execute(script(file));
                }

                st.execute("INSERT INTO app_user (username, full_name, password_hash, role, created_at) "
                        + "VALUES ('u', 'Usuario', 'x', 'ADMIN', now())");
                st.execute("INSERT INTO category (name, position, created_at) VALUES ('Bebidas', 0, now())");
                st.execute("""
                        INSERT INTO product (name, category_id, price, kind, active, created_at) VALUES
                        ('Agua', 1, 1000, 'DIRECT', true, now()),
                        ('Sopa', 1, 4000, 'DISH', true, now()),
                        ('Café', 1, 2000, 'DIRECT', true, now())""");
                st.execute("""
                        INSERT INTO inventory_item (name, item_type, unit_type, unit, quantity_on_hand, created_at)
                        VALUES ('Agua botella', 'OTHER', 'UNIT', 'botella', 10, now()),
                               ('Harina', 'INGREDIENT', 'GRAM', 'g', 5000, now())""");
                st.execute("UPDATE product SET inventory_item_id = 1, units_per_sale = 1 WHERE id = 1");
                st.execute("INSERT INTO inventory_movement (inventory_item_id, type, quantity_change, quantity_after, "
                        + "reason, user_id, created_at) VALUES "
                        + "(1, 'ENTRY', 10, 10, 'Compra', 1, now()), (2, 'ENTRY', 5000, 5000, NULL, 1, now())");

                st.execute(script("V8__inventory_units_recipes.sql"));

                assertThat(scalar(st, "SELECT count(*) FROM product")).as("productos").isEqualTo("3");
                assertThat(scalar(st, "SELECT count(*) FROM inventory_item")).as("artículos").isEqualTo("2");
                assertThat(scalar(st, "SELECT count(*) FROM inventory_movement")).as("historial").isEqualTo("2");

                assertThat(column(st, "SELECT name || '|' || stock_mode FROM product ORDER BY id"))
                        .as("el producto vinculado pasa a ITEM; el resto, a NONE (independiente de kind)")
                        .containsExactly("Agua|ITEM", "Sopa|NONE", "Café|NONE");
                assertThat(column(st, "SELECT reason_code || '|' || coalesce(reason, '-') || '|' || "
                        + "coalesce(input_label, '-') FROM inventory_movement ORDER BY id"))
                        .as("el historial queda con OTHER y sin lo tecleado; el texto del motivo no cambia")
                        .containsExactly("OTHER|Compra|-", "OTHER|-|-");
                assertThat(scalar(st, "SELECT count(*) FROM inventory_item WHERE min_stock IS NOT NULL"))
                        .as("sin mínimo hasta que el administrador lo fije").isEqualTo("0");
                assertThat(scalar(st, "SELECT quantity_on_hand FROM inventory_item WHERE id = 2")).isEqualTo("5000");

                // El historial sigue siendo inmutable.
                assertThatThrownBy(() -> st.execute("UPDATE inventory_movement SET reason = 'otro'"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("inmutable");

                // Motivo coherente con el tipo.
                assertThatThrownBy(() -> st.execute("INSERT INTO inventory_movement (inventory_item_id, type, "
                        + "quantity_change, quantity_after, reason_code, reason, user_id, created_at) "
                        + "VALUES (2, 'ENTRY', 1, 5001, 'WASTE', NULL, 1, now())"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_movement_type_reason");
                assertThatThrownBy(() -> st.execute("INSERT INTO inventory_movement (inventory_item_id, type, "
                        + "quantity_change, quantity_after, reason_code, reason, user_id, created_at) "
                        + "VALUES (2, 'ADJUSTMENT', 1, 5001, 'PURCHASE', 'x', 1, now())"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_movement_type_reason");
                // La instantánea va completa o no va.
                assertThatThrownBy(() -> st.execute("INSERT INTO inventory_movement (inventory_item_id, type, "
                        + "quantity_change, quantity_after, input_quantity, user_id, created_at) "
                        + "VALUES (2, 'ENTRY', 1, 5001, 2.5, 1, now())"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_movement_input");

                // Mínimo en rango.
                st.execute("UPDATE inventory_item SET min_stock = 1000000000 WHERE id = 2");
                assertThatThrownBy(() -> st.execute("UPDATE inventory_item SET min_stock = 1000000001 WHERE id = 2"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_inventory_item_min_stock");
                assertThatThrownBy(() -> st.execute("UPDATE inventory_item SET min_stock = -1 WHERE id = 2"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_inventory_item_min_stock");

                // Un producto vinculado es ITEM y uno ITEM siempre está vinculado.
                assertThatThrownBy(() -> st.execute("UPDATE product SET stock_mode = 'NONE' WHERE id = 1"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_product_stock_mode_link");
                assertThatThrownBy(() -> st.execute("UPDATE product SET stock_mode = 'ITEM' WHERE id = 2"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_product_stock_mode_link");

                // Presentaciones: nombre único por artículo sin distinguir mayúsculas y cantidad en rango.
                st.execute("INSERT INTO inventory_item_presentation (inventory_item_id, name, base_quantity, created_at) "
                        + "VALUES (2, 'Bulto', 50000, now())");
                assertThatThrownBy(() -> st.execute("INSERT INTO inventory_item_presentation "
                        + "(inventory_item_id, name, base_quantity, created_at) VALUES (2, 'BULTO', 1000, now())"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("uq_presentation_item_name");
                assertThatThrownBy(() -> st.execute("INSERT INTO inventory_item_presentation "
                        + "(inventory_item_id, name, base_quantity, created_at) VALUES (2, 'Enorme', 1000001, now())"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_presentation_quantity");

                // Recetas: solo un producto en modo RECIPE tiene líneas, y mientras las tenga no cambia de modo.
                assertThatThrownBy(() -> st.execute("INSERT INTO recipe_line (product_id, inventory_item_id, "
                        + "quantity, position) VALUES (2, 2, 100, 0)"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("fk_recipe_line_product");
                st.execute("UPDATE product SET stock_mode = 'RECIPE' WHERE id = 2");
                st.execute("INSERT INTO recipe_line (product_id, inventory_item_id, quantity, position) "
                        + "VALUES (2, 2, 100, 0)");
                assertThatThrownBy(() -> st.execute("INSERT INTO recipe_line (product_id, inventory_item_id, "
                        + "quantity, position) VALUES (2, 2, 100, 1)"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("uq_recipe_line");
                assertThatThrownBy(() -> st.execute("INSERT INTO recipe_line (product_id, inventory_item_id, "
                        + "quantity, position) VALUES (2, 1, 1000001, 1)"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("ck_recipe_line_quantity");
                assertThatThrownBy(() -> st.execute("UPDATE product SET stock_mode = 'NONE' WHERE id = 2"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("fk_recipe_line_product");
            } finally {
                st.execute("RESET search_path");
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            }
        }
    }
}
