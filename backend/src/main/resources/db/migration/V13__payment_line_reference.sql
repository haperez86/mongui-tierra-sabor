-- Referencia de transacción por línea de pago (docs/14 §5, decisión 5). Solo aditiva: una columna nullable en una tabla
-- existente. Los pagos históricos quedan con referencia nula y siguen siendo consultables; la obligatoriedad por medio
-- (Nequi, Daviplata y transferencia) la valida el servicio al registrar un pago nuevo, no el esquema.
ALTER TABLE payment_line ADD COLUMN reference varchar(60);
