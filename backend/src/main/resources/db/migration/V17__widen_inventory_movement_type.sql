-- D1: 'SALE_REVERSAL' tiene 13 caracteres y inventory_movement.type era varchar(12) (V6). V12 amplió el CHECK de tipos
-- pero no la columna, así que PostgreSQL rechazaba toda reposición por cancelación con "el valor es demasiado largo".
-- Solo amplía el largo (varchar -> varchar mayor): no reescribe filas, no ejecuta UPDATE y no toca el historial.
ALTER TABLE inventory_movement ALTER COLUMN type TYPE varchar(16);
