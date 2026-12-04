-- Inventario como catálogo maestro de artículos; el menú vincula productos a artículos de forma opcional.
-- Solo aditiva: no borra tablas, columnas ni filas. V6 queda intacta.
--   * inventory_item.product_id y product.track_stock quedan deprecados (se conservan; el código ya no los lee).
--   * Las filas existentes de inventory_item se completan desde su producto (nombre y estado); las columnas nuevas
--     del producto solo se rellenan donde había control de existencias.

ALTER TABLE inventory_item
    ADD COLUMN name      varchar(60),
    ADD COLUMN item_type varchar(12) NOT NULL DEFAULT 'OTHER',
    ADD COLUMN unit_type varchar(10) NOT NULL DEFAULT 'UNIT',
    ADD COLUMN active    boolean     NOT NULL DEFAULT true;

-- Los nombres de producto ya son únicos sin distinguir mayúsculas (uq_product_name_lower) y inventory_item.product_id
-- es único, así que copiarlos no puede producir duplicados en el índice único de abajo.
UPDATE inventory_item i
   SET name = p.name,
       active = p.active
  FROM product p
 WHERE p.id = i.product_id;

ALTER TABLE inventory_item ALTER COLUMN name SET NOT NULL;

-- Un artículo ya no pertenece a un producto: los artículos nuevos no tienen product_id.
ALTER TABLE inventory_item ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE inventory_item
    ADD CONSTRAINT ck_inventory_item_name CHECK (length(btrim(name)) > 0),
    ADD CONSTRAINT ck_inventory_item_type CHECK (item_type IN ('BEVERAGE', 'INGREDIENT', 'SUPPLY', 'OTHER')),
    ADD CONSTRAINT ck_inventory_item_unit_type CHECK (unit_type IN ('UNIT', 'GRAM', 'MILLILITER')),
    ADD CONSTRAINT ck_inventory_item_unit_label CHECK (
        unit_type = 'UNIT'
        OR (unit_type = 'GRAM' AND unit = 'g')
        OR (unit_type = 'MILLILITER' AND unit = 'ml'));

CREATE UNIQUE INDEX uq_inventory_item_name_lower ON inventory_item (lower(name));

-- Vinculación opcional del menú con el inventario. units_per_sale se expresa en la unidad base del artículo.
ALTER TABLE product
    ADD COLUMN inventory_item_id bigint,
    ADD COLUMN units_per_sale    integer NOT NULL DEFAULT 1,
    ADD CONSTRAINT fk_product_inventory_item FOREIGN KEY (inventory_item_id) REFERENCES inventory_item (id),
    ADD CONSTRAINT ck_product_units_per_sale CHECK (units_per_sale >= 1 AND units_per_sale <= 1000000);

UPDATE product p
   SET inventory_item_id = i.id
  FROM inventory_item i
 WHERE i.product_id = p.id
   AND p.track_stock;

CREATE INDEX idx_product_inventory_item ON product (inventory_item_id) WHERE inventory_item_id IS NOT NULL;
