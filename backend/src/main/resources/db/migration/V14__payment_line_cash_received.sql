-- Efectivo entregado por el cliente en una línea de pago en efectivo. Solo aditiva: una columna nullable en una tabla
-- existente. `amount` sigue siendo el valor aplicado a la cuenta (lo único que cuentan la caja y los informes); el cambio
-- devuelto NO se guarda, se deriva como cash_received_amount - amount. Los pagos históricos quedan con NULL: nunca se
-- guardó ese dato y no se inventa. Que solo el efectivo lo lleve lo valida el servicio, que conoce los medios.
ALTER TABLE payment_line ADD COLUMN cash_received_amount bigint;
ALTER TABLE payment_line ADD CONSTRAINT payment_line_cash_received_check
    CHECK (cash_received_amount IS NULL OR cash_received_amount >= amount);
