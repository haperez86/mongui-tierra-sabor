-- Reversa manual de V22__admin_corrections.sql. NO la ejecuta Flyway: se corre a mano con psql, con la aplicación
-- detenida o ya desplegada la versión anterior. Si V23 está aplicada, ejecute ANTES V23__reset_operational_data_rollback.sql.
--
--   pg_dump -Fc mongui > mongui_antes_de_revertir.dump      # respaldo previo, siempre
--   psql -v ON_ERROR_STOP=1 -1 -d mongui -f V22__admin_corrections_rollback.sql
--
-- Se niega a correr si ya hay datos anulados (cuentas, pagos o cajas VOIDED): el esquema anterior no los distingue y
-- volverían a contar como ventas y caja. En ese caso restaure el respaldo previo a la migración (pg_dump de despliegue).
-- Conserva la auditoría renombrándola. Borra la fila 22 de flyway_schema_history para poder reaplicar V22.

BEGIN;

DO $$
DECLARE
    voided bigint;
BEGIN
    SELECT (SELECT count(*) FROM account WHERE status = 'VOIDED')
         + (SELECT count(*) FROM payment WHERE status = 'VOIDED')
         + (SELECT count(*) FROM cash_session WHERE status = 'VOIDED')
    INTO voided;
    IF voided > 0 THEN
        RAISE EXCEPTION 'Reversa abortada: hay % registro(s) anulados; restaure el respaldo previo a V22', voided;
    END IF;
END $$;

ALTER TABLE cash_movement DROP COLUMN voided_at;

ALTER TABLE cash_session DROP CONSTRAINT ck_cash_session_closed;
ALTER TABLE cash_session DROP CONSTRAINT ck_cash_session_status;
ALTER TABLE cash_session ADD CONSTRAINT ck_cash_session_status CHECK (status IN ('OPEN', 'CLOSED'));
ALTER TABLE cash_session ADD CONSTRAINT ck_cash_session_closed CHECK (
    (status = 'OPEN' AND closed_by IS NULL AND closed_at IS NULL
        AND expected_cash IS NULL AND counted_cash IS NULL AND difference IS NULL)
    OR (status = 'CLOSED' AND closed_by IS NOT NULL AND closed_at IS NOT NULL
        AND expected_cash IS NOT NULL AND counted_cash IS NOT NULL
        AND difference IS NOT NULL AND difference = counted_cash - expected_cash));
ALTER TABLE cash_session DROP CONSTRAINT fk_cash_session_voided_by;
ALTER TABLE cash_session DROP COLUMN voided_by, DROP COLUMN voided_at, DROP COLUMN version;

ALTER TABLE payment DROP CONSTRAINT ck_payment_voided_marks;
ALTER TABLE payment DROP CONSTRAINT ck_payment_status;
ALTER TABLE payment DROP CONSTRAINT fk_payment_voided_by;
ALTER TABLE payment DROP COLUMN voided_by, DROP COLUMN voided_at, DROP COLUMN status;

DROP INDEX uq_account_table_not_closed;
ALTER TABLE account DROP CONSTRAINT ck_account_status;
ALTER TABLE account DROP CONSTRAINT ck_account_closed_at;
ALTER TABLE account ADD CONSTRAINT ck_account_status CHECK (status IN ('OPEN', 'PAYMENT_REQUESTED', 'CLOSED', 'CANCELLED'));
ALTER TABLE account ADD CONSTRAINT ck_account_closed_at CHECK ((status IN ('CLOSED', 'CANCELLED')) = (closed_at IS NOT NULL));
CREATE UNIQUE INDEX uq_account_table_not_closed ON account (table_id) WHERE status NOT IN ('CLOSED', 'CANCELLED');

ALTER TABLE correction_audit RENAME TO correction_audit_rolled_back;

DELETE FROM flyway_schema_history WHERE version = '22';

COMMIT;
