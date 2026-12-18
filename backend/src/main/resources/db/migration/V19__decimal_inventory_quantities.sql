-- Cantidades de inventario con decimales (por ejemplo 6,85 g). Todas las cantidades en unidad base pasan de bigint a
-- numeric(14, 3): hasta 11 enteros y 3 decimales. El cambio es sin pérdida: cada entero existente se conserva con
-- ".000", y los CHECK vigentes (rangos y signos) siguen valiendo porque comparan números. El historial sigue
-- inmutable: reescribir el tipo de la columna no dispara el trigger de UPDATE por fila.

ALTER TABLE inventory_item
    ALTER COLUMN quantity_on_hand TYPE numeric(14, 3),
    ALTER COLUMN min_stock TYPE numeric(14, 3);

ALTER TABLE inventory_movement
    ALTER COLUMN quantity_change TYPE numeric(14, 3),
    ALTER COLUMN quantity_after TYPE numeric(14, 3);

ALTER TABLE inventory_item_presentation
    ALTER COLUMN base_quantity TYPE numeric(14, 3);

ALTER TABLE recipe_line
    ALTER COLUMN quantity TYPE numeric(14, 3);

ALTER TABLE purchase_line
    ALTER COLUMN base_quantity TYPE numeric(14, 3);
