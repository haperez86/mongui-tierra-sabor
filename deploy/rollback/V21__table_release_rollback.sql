-- Reversa manual de V21__table_release.sql. NO la ejecuta Flyway: se corre a mano con psql, DESPUÉS de desplegar de
-- nuevo la versión anterior de la aplicación (que no conoce CANCELLED) o con la aplicación detenida.
--
--   pg_dump -Fc mongui > mongui_antes_de_revertir.dump      # respaldo previo, siempre
--   psql -v ON_ERROR_STOP=1 -1 -d mongui -f V21__table_release_rollback.sql
--
-- Qué hace:
--  * Las cuentas CANCELLED pasan a CLOSED (conservan su closed_at): el esquema anterior no admite CANCELLED y las
--    cuentas no se borran. No tienen pago, así que no afectan informes ni cierres de caja (se basan en pagos).
--  * Restaura los CHECK y el índice únicos parcial anteriores.
--  * Conserva la auditoría renombrándola (no se pierde el rastro de lo liberado ni del dinero no cobrado).
--  * Borra la fila 21 de flyway_schema_history para que V21 pueda volver a aplicarse.
-- Si la versión anterior de la aplicación vuelve con la V21 ya aplicada, el esquema sigue siendo compatible con ella.

BEGIN;

UPDATE account SET status = 'CLOSED' WHERE status = 'CANCELLED';

ALTER TABLE account DROP CONSTRAINT ck_account_status;
ALTER TABLE account DROP CONSTRAINT ck_account_closed_at;
ALTER TABLE account ADD CONSTRAINT ck_account_status CHECK (status IN ('OPEN', 'PAYMENT_REQUESTED', 'CLOSED'));
ALTER TABLE account ADD CONSTRAINT ck_account_closed_at CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL));

DROP INDEX uq_account_table_not_closed;
CREATE UNIQUE INDEX uq_account_table_not_closed ON account (table_id) WHERE status <> 'CLOSED';

ALTER TABLE table_release_audit RENAME TO table_release_audit_rolled_back;

DELETE FROM flyway_schema_history WHERE version = '21';

COMMIT;
