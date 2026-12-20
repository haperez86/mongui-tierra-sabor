-- Reversa manual de V23__reset_operational_data.sql. NO la ejecuta Flyway: se corre a mano con psql.
--
--   psql -v ON_ERROR_STOP=1 -1 -d mongui -f V23__reset_operational_data_rollback.sql
--
-- Solo quita la función de reinicio y la fila 23 de flyway_schema_history. Un reinicio YA EJECUTADO no se deshace con
-- este script: borró filas; se recupera restaurando el respaldo que el reinicio generó (carpeta de respaldos, archivos
-- mongui_reset_*.dump) con pg_restore. Ejecute este script ANTES de V22__admin_corrections_rollback.sql.

BEGIN;

DROP FUNCTION IF EXISTS reset_operational_data(bigint);
DELETE FROM flyway_schema_history WHERE version = '23';

COMMIT;
