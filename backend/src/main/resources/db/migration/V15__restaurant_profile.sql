-- Perfil del restaurante de ESTA instalación (una instalación = un restaurante; no hay multi-tenant).
-- Solo aditiva: dos tablas nuevas, sin tocar las existentes. La restricción id = 1 impide un segundo perfil.
-- La fila inicial lleva los valores actuales de Monguí Tierra y Sabor para que la aplicación funcione antes de que el
-- administrador configure nada; ON CONFLICT DO NOTHING garantiza que nunca pisa una configuración ya guardada.
-- Los comprobantes no guardan una instantánea del establecimiento: se arman al consultarlos con el perfil vigente.
CREATE TABLE restaurant_profile (
    id              smallint     PRIMARY KEY DEFAULT 1,
    name            varchar(80)  NOT NULL,
    address         varchar(150),
    phone           varchar(30),
    email           varchar(120),
    receipt_footer  varchar(160),
    logo_updated_at timestamptz,
    updated_at      timestamptz  NOT NULL DEFAULT now(),
    updated_by      bigint,
    CONSTRAINT ck_restaurant_profile_single CHECK (id = 1),
    CONSTRAINT ck_restaurant_profile_name CHECK (length(btrim(name)) > 0),
    CONSTRAINT fk_restaurant_profile_user FOREIGN KEY (updated_by) REFERENCES app_user (id)
);

-- El logo va aparte para que leer el perfil nunca cargue los bytes. Una sola imagen pequeña (máximo 1 MB, validada
-- en el servicio) por instalación; PostgreSQL la conserva con el resto de los datos, sin carpeta ni proveedor externos.
CREATE TABLE restaurant_logo (
    id           smallint    PRIMARY KEY DEFAULT 1,
    content_type varchar(30) NOT NULL,
    data         bytea       NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_restaurant_logo_single CHECK (id = 1),
    CONSTRAINT ck_restaurant_logo_size CHECK (octet_length(data) BETWEEN 1 AND 1048576)
);

INSERT INTO restaurant_profile (id, name) VALUES (1, 'Monguí Tierra y Sabor') ON CONFLICT (id) DO NOTHING;
