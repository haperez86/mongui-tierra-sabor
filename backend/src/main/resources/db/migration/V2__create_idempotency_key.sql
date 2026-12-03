-- Claves de idempotencia para operaciones que crean registros (pedidos y cobros en fases posteriores).
-- Ventana de idempotencia: 24 horas. Pasado ese plazo IdempotencyService.purgeExpired() borra la fila.
-- La fila se inserta en la misma transacción de la operación: un rollback la borra y el reintento se ejecuta normal.
CREATE TABLE idempotency_key (
    id            bigserial PRIMARY KEY,
    key           varchar(80)  NOT NULL,
    user_id       bigint       NOT NULL,
    operation     varchar(40)  NOT NULL,
    request_hash  varchar(64)  NOT NULL,
    status        integer,
    response_body text,
    created_at    timestamptz  NOT NULL,
    CONSTRAINT uq_idempotency_key UNIQUE (key, user_id, operation)
);

-- La purga borra por antigüedad (created_at < ahora - 24 h); sin este índice sería un recorrido completo.
CREATE INDEX idx_idempotency_key_created_at ON idempotency_key (created_at);
