-- Reinicio de datos operativos ("poner en cero"): una función SECURITY DEFINER que solo usa este reinicio. Es lo único
-- de la aplicación que borra filas operativas, y lo hace sin desactivar ni modificar el trigger de inventory_movement:
-- TRUNCATE no dispara triggers de fila, así que el historial inmutable se conserva copiando a una tabla temporal los
-- movimientos que no son de venta (entradas, salidas y ajustes) y reinsertándolos con los mismos ids; las ventas y sus
-- reversas se sustituyen por UN ajuste neto por insumo, de modo que la suma de movimientos siga igualando la existencia.
--
-- Todo ocurre en la transacción de quien la llama. Si algo falla (cuentas abiertas, existencia que no cuadra con los
-- movimientos) lanza una excepción y la transacción entera se revierte: no queda nada borrado. Reversa: deploy/rollback/.
--
-- Conserva: app_user, category, product, option_*, product_option_group, inventory_item (existencias), presentaciones,
-- recipe_line, dining_table, payment_method, restaurant_profile/logo, supplier, purchase y purchase_line.

CREATE FUNCTION reset_operational_data(p_actor_id bigint) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    deleted     jsonb;
    mismatches  bigint;
    adjustments bigint;
BEGIN
    -- Bloqueo exclusivo antes de comprobar: nadie abre una cuenta ni cobra mientras se decide si se puede reiniciar.
    LOCK TABLE account, command, command_item, command_item_option, payment, payment_line, cash_session,
        cash_movement, cash_count, cash_method_report, notification, idempotency_key, table_release_audit,
        inventory_movement IN ACCESS EXCLUSIVE MODE;

    IF EXISTS (SELECT 1 FROM account WHERE status IN ('OPEN', 'PAYMENT_REQUESTED')) THEN
        RAISE EXCEPTION 'OPEN_ACCOUNTS_EXIST: hay cuentas abiertas; ciérralas o libera las mesas antes de reiniciar';
    END IF;

    deleted := jsonb_build_object(
        'accounts', (SELECT count(*) FROM account),
        'commands', (SELECT count(*) FROM command),
        'items', (SELECT count(*) FROM command_item),
        'itemOptions', (SELECT count(*) FROM command_item_option),
        'payments', (SELECT count(*) FROM payment),
        'paymentLines', (SELECT count(*) FROM payment_line),
        'cashSessions', (SELECT count(*) FROM cash_session),
        'cashMovements', (SELECT count(*) FROM cash_movement),
        'cashCounts', (SELECT count(*) FROM cash_count),
        'cashMethodReports', (SELECT count(*) FROM cash_method_report),
        'notifications', (SELECT count(*) FROM notification),
        'idempotencyKeys', (SELECT count(*) FROM idempotency_key),
        'releaseAudits', (SELECT count(*) FROM table_release_audit),
        'saleMovements', (SELECT count(*) FROM inventory_movement WHERE type IN ('SALE', 'SALE_REVERSAL')));

    -- Lo que sobrevive del historial de inventario y el consumo neto de las ventas por insumo.
    CREATE TEMP TABLE reset_kept_movements ON COMMIT DROP AS
        SELECT * FROM inventory_movement WHERE type NOT IN ('SALE', 'SALE_REVERSAL');
    CREATE TEMP TABLE reset_sale_net ON COMMIT DROP AS
        SELECT inventory_item_id, sum(quantity_change) AS net
        FROM inventory_movement WHERE type IN ('SALE', 'SALE_REVERSAL')
        GROUP BY inventory_item_id HAVING sum(quantity_change) <> 0;

    -- Una sola sentencia: inventory_movement referencia command_item (V12) y debe truncarse con él. Reinicia las
    -- identidades y la secuencia de tickets (account_ticket_seq pertenece a account.ticket_number).
    TRUNCATE TABLE table_release_audit, cash_method_report, cash_count, cash_movement, payment_line, payment,
        cash_session, notification, command_item_option, inventory_movement, command_item, command, account,
        idempotency_key RESTART IDENTITY;
    ALTER SEQUENCE account_ticket_seq RESTART WITH 1;

    INSERT INTO inventory_movement SELECT * FROM reset_kept_movements;
    PERFORM setval(pg_get_serial_sequence('inventory_movement', 'id'),
                   coalesce((SELECT max(id) FROM inventory_movement), 1),
                   EXISTS (SELECT 1 FROM inventory_movement));

    INSERT INTO inventory_movement (inventory_item_id, type, quantity_change, quantity_after, reason, user_id,
                                    created_at, reason_code)
    SELECT n.inventory_item_id, 'ADJUSTMENT', n.net, i.quantity_on_hand,
           'Reinicio de datos operativos: consumo neto de ventas', p_actor_id, now(), 'OTHER'
    FROM reset_sale_net n JOIN inventory_item i ON i.id = n.inventory_item_id;
    GET DIAGNOSTICS adjustments = ROW_COUNT;

    -- Validación final: la existencia de cada insumo debe ser la suma de sus movimientos. Si no, se revierte todo.
    SELECT count(*) INTO mismatches
    FROM inventory_item i
    WHERE i.quantity_on_hand <> coalesce((SELECT sum(m.quantity_change) FROM inventory_movement m
                                          WHERE m.inventory_item_id = i.id), 0);
    IF mismatches > 0 THEN
        RAISE EXCEPTION 'INVENTORY_MISMATCH: % insumo(s) no cuadran con sus movimientos; no se borró nada', mismatches;
    END IF;

    RETURN deleted || jsonb_build_object('inventoryAdjustments', adjustments);
END;
$$;

-- Solo el dueño (el usuario de la aplicación) la ejecuta; si la aplicación usa otro usuario, ver el runbook (GRANT).
REVOKE ALL ON FUNCTION reset_operational_data(bigint) FROM PUBLIC;
