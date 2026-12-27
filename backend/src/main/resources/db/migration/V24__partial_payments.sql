-- Partial payments (abonos): an account may now have several payments. Existing rows are not modified.
-- Rollback: deploy/rollback/V24__partial_payments_rollback.sql

ALTER TABLE payment DROP CONSTRAINT uq_payment_account;
CREATE INDEX ix_payment_account ON payment (account_id);

-- Balance left on the account right after this payment, to reprint its receipt. NULL on earlier payments.
ALTER TABLE payment ADD COLUMN balance_after bigint;
ALTER TABLE payment ADD CONSTRAINT ck_payment_balance_after CHECK (balance_after IS NULL OR balance_after >= 0);

-- "Saldo no cobrado": set only when an administrator closes a partially paid account. Not sales, not cash.
ALTER TABLE account ADD COLUMN written_off_amount bigint;
ALTER TABLE account ADD CONSTRAINT ck_account_written_off
    CHECK (written_off_amount IS NULL OR (written_off_amount > 0 AND status = 'CANCELLED'));

ALTER TABLE correction_audit DROP CONSTRAINT ck_correction_audit_kind;
ALTER TABLE correction_audit ADD CONSTRAINT ck_correction_audit_kind CHECK (kind IN
    ('ITEM_REMOVED', 'ACCOUNT_VOIDED', 'CASH_SESSION_VOIDED', 'DATA_RESET',
     'PARTIAL_PAYMENT_VOIDED', 'BALANCE_WRITTEN_OFF'));

-- Last line of defense: the active payments of an account never exceed its total. The account row is locked
-- first, so two concurrent inserts are serialized even if the application did not lock it.
CREATE FUNCTION payment_within_account_total() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    account_total bigint;
    already_paid bigint;
BEGIN
    IF NEW.status <> 'ACTIVE' THEN
        RETURN NEW;
    END IF;
    PERFORM 1 FROM account WHERE id = NEW.account_id FOR UPDATE;
    SELECT coalesce(sum(quantity * unit_price), 0) INTO account_total
        FROM command_item WHERE account_id = NEW.account_id AND status <> 'CANCELLED';
    SELECT coalesce(sum(total), 0) INTO already_paid
        FROM payment WHERE account_id = NEW.account_id AND status = 'ACTIVE';
    IF already_paid + NEW.total > account_total THEN
        RAISE EXCEPTION 'payment exceeds account balance (account %, total %, paid %, new %)',
            NEW.account_id, account_total, already_paid, NEW.total
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_payment_within_account_total';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_payment_within_account_total
    BEFORE INSERT ON payment FOR EACH ROW EXECUTE FUNCTION payment_within_account_total();
