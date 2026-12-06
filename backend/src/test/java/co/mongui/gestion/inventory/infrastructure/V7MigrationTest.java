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
 * V7 sobre datos reales de V6: corre V1 a V6 en un esquema aislado de la base de pruebas, carga productos con y sin
 * control de existencias, aplica V7 y comprueba que completa las filas sin perder nada y sin chocar con los índices
 * únicos. No toca las tablas reales ni ninguna otra base.
 */
class V7MigrationTest extends IntegrationTest {

    private static final String SCHEMA = "mig_v7_test";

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
    @DisplayName("S15 V7 completa los artículos y vínculos desde los datos de V6, sin perder filas ni historial y sin duplicados")
    void v7BackfillsV6DataWithoutLosingAnything() throws Exception {
        try (Connection connection = DriverManager.getConnection(env.getProperty("spring.datasource.url"),
                env.getProperty("spring.datasource.username"), env.getProperty("spring.datasource.password"));
                Statement st = connection.createStatement()) {
            st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            st.execute("CREATE SCHEMA " + SCHEMA);
            try {
                st.execute("SET search_path TO " + SCHEMA);
                for (String file : List.of("V1__create_app_user.sql", "V2__create_idempotency_key.sql",
                        "V3__create_category.sql", "V4__create_product.sql", "V5__create_dining_table.sql",
                        "V6__create_inventory.sql")) {
                    st.execute(script(file));
                }

                st.execute("INSERT INTO app_user (username, full_name, password_hash, role, created_at) "
                        + "VALUES ('u', 'Usuario', 'x', 'ADMIN', now())");
                st.execute("INSERT INTO category (name, position, created_at) VALUES ('Bebidas', 0, now())");
                st.execute("""
                        INSERT INTO product (name, category_id, price, kind, active, created_at) VALUES
                        ('Agua', 1, 1000, 'DIRECT', true, now()),
                        ('Café', 1, 2000, 'DIRECT', true, now()),
                        ('Postre viejo', 1, 3000, 'DIRECT', false, now()),
                        ('Sopa', 1, 4000, 'DISH', true, now()),
                        ('Antes con control', 1, 5000, 'DIRECT', true, now())""");
                st.execute("""
                        INSERT INTO inventory_item (product_id, unit, quantity_on_hand, created_at) VALUES
                        (1, 'botella', 10, now()), (2, 'bolsa', 4, now()), (3, 'porción', 3, now()),
                        (5, 'unidad', 7, now())""");
                st.execute("UPDATE product SET track_stock = true WHERE id IN (1, 2, 3)");
                st.execute("INSERT INTO inventory_movement (inventory_item_id, type, quantity_change, quantity_after, "
                        + "reason, user_id, created_at) VALUES (1, 'ENTRY', 10, 10, 'Compra', 1, now())");

                st.execute(script("V7__inventory_master_catalog.sql"));

                assertThat(scalar(st, "SELECT count(*) FROM product")).as("productos").isEqualTo("5");
                assertThat(scalar(st, "SELECT count(*) FROM inventory_item")).as("artículos").isEqualTo("4");
                assertThat(scalar(st, "SELECT count(*) FROM inventory_movement")).as("historial").isEqualTo("1");

                assertThat(column(st, """
                        SELECT i.name || '|' || i.active || '|' || i.item_type || '|' || i.unit_type || '|'
                               || i.unit || '|' || i.quantity_on_hand
                        FROM inventory_item i ORDER BY i.id"""))
                        .as("nombre y estado copiados del producto; clase y unidad base por defecto; unidad y existencia intactas")
                        .containsExactly("Agua|true|OTHER|UNIT|botella|10", "Café|true|OTHER|UNIT|bolsa|4",
                                "Postre viejo|false|OTHER|UNIT|porción|3", "Antes con control|true|OTHER|UNIT|unidad|7");
                assertThat(column(st, "SELECT p.name || '|' || coalesce(i.name, '-') || '|' || p.units_per_sale "
                        + "FROM product p LEFT JOIN inventory_item i ON i.id = p.inventory_item_id ORDER BY p.id"))
                        .as("solo los productos con control quedan vinculados a su artículo")
                        .containsExactly("Agua|Agua|1", "Café|Café|1", "Postre viejo|Postre viejo|1", "Sopa|-|1",
                                "Antes con control|-|1");

                assertThat(scalar(st, "SELECT count(*) FROM inventory_item WHERE product_id IS NOT NULL"))
                        .as("product_id de V6 se conserva").isEqualTo("4");
                assertThat(scalar(st, "SELECT count(*) FROM product WHERE track_stock")).as("track_stock se conserva")
                        .isEqualTo("3");
                assertThat(column(st, """
                        SELECT lower(name) FROM inventory_item GROUP BY lower(name) HAVING count(*) > 1"""))
                        .as("sin nombres duplicados").isEmpty();

                // El índice único de nombres está activo y los artículos nuevos no necesitan producto.
                assertThatThrownBy(() -> st.execute(
                        "INSERT INTO inventory_item (name, unit, created_at) VALUES ('AGUA', 'u', now())"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("uq_inventory_item_name_lower");
                st.execute("INSERT INTO inventory_item (name, item_type, unit_type, unit, created_at) "
                        + "VALUES ('Harina', 'INGREDIENT', 'GRAM', 'g', now())");
                // El historial sigue siendo inmutable.
                assertThatThrownBy(() -> st.execute("UPDATE inventory_movement SET reason = 'otro'"))
                        .isInstanceOf(SQLException.class).hasMessageContaining("inmutable");
            } finally {
                st.execute("RESET search_path");
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            }
        }
    }
}
