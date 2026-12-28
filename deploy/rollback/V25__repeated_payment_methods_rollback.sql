-- Reversa manual de V25__repeated_payment_methods.sql. NO la ejecuta Flyway: se corre a mano con psql, con la
-- aplicación detenida o ya desplegada la versión anterior. La versión anterior funciona sobre el esquema V25 sin
-- correr esto; este script solo sirve para devolver el esquema a V24.
--
--   pg_dump -Fc mongui > mongui_antes_de_revertir.dump      # respaldo previo, siempre
--   psql -v ON_ERROR_STOP=1 -d mongui -f V25__repeated_payment_methods_rollback.sql   # sin -1: el script abre su transacción
--
-- Se niega a correr si algún pago ya tiene un medio repetido: el esquema anterior no lo puede representar y no se
-- borra ni se une ninguna línea. Borra la fila 25 de flyway_schema_history para poder reaplicar V25.

BEGIN;

DO $$
DECLARE
    blocking bigint;
BEGIN
    SELECT count(*) INTO blocking
        FROM (SELECT payment_id FROM payment_line GROUP BY payment_id, method_code HAVING count(*) > 1) x;
    IF blocking > 0 THEN
        RAISE EXCEPTION 'Reversa abortada: hay % pago(s) con un medio repetido', blocking;
    END IF;
END $$;

DROP INDEX uq_payment_line_cash;
ALTER TABLE payment_line ADD CONSTRAINT uq_payment_line_method UNIQUE (payment_id, method_code);

DELETE FROM flyway_schema_history WHERE version = '25';

COMMIT;
