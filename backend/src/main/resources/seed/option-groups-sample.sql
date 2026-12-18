-- OPTIONAL sample data for product options. Flyway does NOT run this file (it is outside db/migration): run it by hand
-- against a TEST or demo database only, e.g.
--   psql "$DB_URL" -f src/main/resources/seed/option-groups-sample.sql
-- It is idempotent: every statement skips what already exists, so it can be run many times. Nothing is overwritten or
-- deleted; products that already exist keep their price and get the groups assigned.
--
--   Gaseosa personal 350ml -> Sabor (required, one): Coca-Cola, Manzana, Naranja, Uva, Colombiana
--   Cerveza                -> Marca (required, one): Águila, Poker, Club Colombia
--   Arepa rellena          -> Tipo  (required, one): Ranchera, De la casa

BEGIN;

-- Categories and products (only if missing).
INSERT INTO category (name, position, active, created_at)
SELECT 'Bebidas', COALESCE((SELECT max(position) FROM category), -1) + 1, true, now()
WHERE NOT EXISTS (SELECT 1 FROM category WHERE lower(name) = 'bebidas');

INSERT INTO category (name, position, active, created_at)
SELECT 'Platos', COALESCE((SELECT max(position) FROM category), -1) + 1, true, now()
WHERE NOT EXISTS (SELECT 1 FROM category WHERE lower(name) = 'platos');

INSERT INTO product (name, category_id, price, kind, active, created_at)
SELECT 'Gaseosa personal 350ml', (SELECT id FROM category WHERE lower(name) = 'bebidas'), 3000, 'DIRECT', true, now()
WHERE NOT EXISTS (SELECT 1 FROM product WHERE lower(name) = lower('Gaseosa personal 350ml'));

INSERT INTO product (name, category_id, price, kind, active, created_at)
SELECT 'Cerveza', (SELECT id FROM category WHERE lower(name) = 'bebidas'), 5000, 'DIRECT', true, now()
WHERE NOT EXISTS (SELECT 1 FROM product WHERE lower(name) = lower('Cerveza'));

INSERT INTO product (name, category_id, price, kind, active, created_at)
SELECT 'Arepa rellena', (SELECT id FROM category WHERE lower(name) = 'platos'), 8000, 'DISH', true, now()
WHERE NOT EXISTS (SELECT 1 FROM product WHERE lower(name) = lower('Arepa rellena'));

-- Groups: required, single choice (min = max = 1).
INSERT INTO option_group (name, required, multiple, min_select, max_select, sort_order, active)
SELECT v.name, true, false, 1, 1, v.sort_order, true
FROM (VALUES ('Sabor', 0), ('Marca', 1), ('Tipo de arepa', 2)) AS v(name, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM option_group g WHERE lower(g.name) = lower(v.name));

-- Choices (surcharge 0, no inventory link: link them from the admin screen when the stock items exist).
INSERT INTO option_choice (group_id, name, extra_price, sort_order, available, active)
SELECT (SELECT id FROM option_group WHERE lower(name) = lower(v.grp)), v.name, 0, v.sort_order, true, true
FROM (VALUES
    ('Sabor', 'Coca-Cola', 0), ('Sabor', 'Manzana', 1), ('Sabor', 'Naranja', 2), ('Sabor', 'Uva', 3),
    ('Sabor', 'Colombiana', 4),
    ('Marca', 'Águila', 0), ('Marca', 'Poker', 1), ('Marca', 'Club Colombia', 2),
    ('Tipo de arepa', 'Ranchera', 0), ('Tipo de arepa', 'De la casa', 1)
) AS v(grp, name, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM option_choice c
                  WHERE c.group_id = (SELECT id FROM option_group WHERE lower(name) = lower(v.grp))
                    AND lower(c.name) = lower(v.name));

-- Assign the groups to the products (skips existing assignments).
INSERT INTO product_option_group (product_id, group_id, sort_order)
SELECT p.id, g.id, 0
FROM (VALUES ('Gaseosa personal 350ml', 'Sabor'), ('Cerveza', 'Marca'), ('Arepa rellena', 'Tipo de arepa')) AS v(prod, grp)
JOIN product p ON lower(p.name) = lower(v.prod)
JOIN option_group g ON lower(g.name) = lower(v.grp)
WHERE NOT EXISTS (SELECT 1 FROM product_option_group x WHERE x.product_id = p.id AND x.group_id = g.id);

COMMIT;
