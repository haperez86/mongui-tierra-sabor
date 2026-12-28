-- A payment may repeat an electronic method (several people paying by Nequi). Cash stays in a single line per
-- payment. No row is modified.
-- Rollback: deploy/rollback/V25__repeated_payment_methods_rollback.sql

ALTER TABLE payment_line DROP CONSTRAINT uq_payment_line_method;
CREATE UNIQUE INDEX uq_payment_line_cash ON payment_line (payment_id) WHERE method_code = 'CASH';
