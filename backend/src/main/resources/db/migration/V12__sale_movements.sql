-- Fase 4B: descuento automático de inventario por comanda. Solo aditiva: ensancha los CHECK de tipo y motivo, añade
-- command_item_id (nulo en los movimientos manuales) y una clave única parcial. No reescribe filas: el historial sigue
-- inmutable (agregar columnas y restricciones no ejecuta UPDATE, así que el trigger no interviene).

ALTER TABLE inventory_movement ADD COLUMN command_item_id bigint;
ALTER TABLE inventory_movement ADD CONSTRAINT fk_inventory_movement_command_item
    FOREIGN KEY (command_item_id) REFERENCES command_item (id);

ALTER TABLE inventory_movement DROP CONSTRAINT ck_inventory_movement_type;
ALTER TABLE inventory_movement ADD CONSTRAINT ck_inventory_movement_type
    CHECK (type IN ('ENTRY', 'EXIT', 'ADJUSTMENT', 'SALE', 'SALE_REVERSAL'));

ALTER TABLE inventory_movement DROP CONSTRAINT ck_inventory_movement_sign;
ALTER TABLE inventory_movement ADD CONSTRAINT ck_inventory_movement_sign CHECK (
    (type = 'ENTRY' AND quantity_change > 0)
    OR (type = 'EXIT' AND quantity_change < 0)
    OR (type = 'ADJUSTMENT' AND quantity_change <> 0)
    OR (type = 'SALE' AND quantity_change < 0)
    OR (type = 'SALE_REVERSAL' AND quantity_change > 0));

ALTER TABLE inventory_movement DROP CONSTRAINT ck_movement_type_reason;
ALTER TABLE inventory_movement ADD CONSTRAINT ck_movement_type_reason CHECK (
    (type = 'ENTRY' AND reason_code IN ('PURCHASE', 'OTHER'))
    OR (type = 'EXIT' AND reason_code IN ('WASTE', 'OTHER'))
    OR (type IN ('ADJUSTMENT', 'SALE', 'SALE_REVERSAL') AND reason_code = 'OTHER'));

-- Un movimiento de venta siempre lleva su plato y uno manual nunca.
ALTER TABLE inventory_movement ADD CONSTRAINT ck_movement_command_item
    CHECK ((type IN ('SALE', 'SALE_REVERSAL')) = (command_item_id IS NOT NULL));

-- Defensa final contra el doble descuento y la doble reposición: un plato descuenta cada artículo una sola vez y lo
-- repone una sola vez (un plato con receta tiene varios artículos, por eso la clave incluye el artículo).
CREATE UNIQUE INDEX uq_movement_command_item_item_type
    ON inventory_movement (command_item_id, inventory_item_id, type) WHERE command_item_id IS NOT NULL;
CREATE INDEX idx_inventory_movement_command_item ON inventory_movement (command_item_id) WHERE command_item_id IS NOT NULL;
