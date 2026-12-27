-- Reversa manual de V24__partial_payments.sql. NO la ejecuta Flyway: se corre a mano con psql, con la aplicación
-- detenida o ya desplegada la versión anterior. La versión anterior funciona sobre el esquema V24 sin correr esto
-- mientras no existan abonos; este script solo sirve para devolver el esquema a V23.
--
--   pg_dump -Fc mongui > mongui_antes_de_revertir.dump      # respaldo previo, siempre
--   psql -v ON_ERROR_STOP=1 -1 -d mongui -f V24__partial_payments_rollback.sql
--
-- Se niega a correr si hay cuentas vivas con algún pago, cuentas con más de un pago, saldos no cobrados o auditoría de abonos: el esquema anterior
-- no los puede representar. Borra la fila 24 de flyway_schema_history para poder reaplicar V24.

BEGIN;

DO $$
DECLARE
    blocking bigint;
BEGIN
    SELECT (SELECT count(*) FROM (SELECT account_id FROM payment GROUP BY account_id HAVING count(*) > 1) x)
         + (SELECT count(*) FROM payment p JOIN account a ON a.id = p.account_id
             WHERE a.status IN ('OPEN', 'PAYMENT_REQUESTED'))
         + (SELECT count(*) FROM account WHERE written_off_amount IS NOT NULL)
         + (SELECT count(*) FROM correction_audit WHERE kind IN ('PARTIAL_PAYMENT_VOIDED', 'BALANCE_WRITTEN_OFF'))
    INTO blocking;
    IF blocking > 0 THEN
        RAISE EXCEPTION 'Reversa abortada: hay % registro(s) de abonos o saldos no cobrados', blocking;
    END IF;
END $$;

DROP TRIGGER trg_payment_within_account_total ON payment;
DROP FUNCTION payment_within_account_total();

ALTER TABLE correction_audit DROP CONSTRAINT ck_correction_audit_kind;
ALTER TABLE correction_audit ADD CONSTRAINT ck_correction_audit_kind CHECK (kind IN
    ('ITEM_REMOVED', 'ACCOUNT_VOIDED', 'CASH_SESSION_VOIDED', 'DATA_RESET'));

ALTER TABLE account DROP CONSTRAINT ck_account_written_off;
ALTER TABLE account DROP COLUMN written_off_amount;

ALTER TABLE payment DROP CONSTRAINT ck_payment_balance_after;
ALTER TABLE payment DROP COLUMN balance_after;
DROP INDEX ix_payment_account;
ALTER TABLE payment ADD CONSTRAINT uq_payment_account UNIQUE (account_id);

DELETE FROM flyway_schema_history WHERE version = '24';

COMMIT;
