# 21. Validación contra PostgreSQL real (procedimiento aislado)

Las migraciones V1 a V16 y el SQL de `JdbcReportQueries`, `JdbcCostQueries` y `JdbcCashierActivityQueries` **nunca se han ejecutado contra un PostgreSQL**. Esta guía describe cómo validarlas en una instancia desechable, sin tocar la base de desarrollo ni la de producción. Resultado de la auditoría estática previa: no se encontró ningún defecto cierto (ver informe de la sesión); lo que sigue es la prueba dinámica.

## 1. Requisitos y reglas

- PostgreSQL 15 o 16 (servicio local o contenedor que el propietario arranque). Solo la instancia desechable; nunca `mongui_dev` ni producción.
- Los nombres de las bases de prueba **deben terminar en `_test`** (`TestDatabaseGuard` aborta si no).
- `TestFlywayConfig` ejecuta `flyway.clean()` + `migrate()` y cada prueba hace `TRUNCATE ... CASCADE` de todas las tablas: la base de `DB_TEST_URL` se destruye en cada ejecución.
- Las pruebas leen `DB_TEST_URL` del **entorno del proceso** (`System.getenv`), no solo de `.env`: expórtela en la sesión.

## 2. Crear base y rol desechables

Con un superusuario de la instancia desechable (puerto 5433 como ejemplo, para no chocar con otra instalación):

```bash
psql -h localhost -p 5433 -U postgres <<'SQL'
CREATE ROLE mongui_val LOGIN PASSWORD 'cambiar-esta-clave-val';
CREATE DATABASE mongui_val_test OWNER mongui_val;
SQL
```

Contenedor (solo si el propietario lo autoriza):

```bash
docker run -d --name mongui-pg-val -e POSTGRES_PASSWORD=val -p 5433:5432 postgres:16
```

## 3. Variables de entorno

PowerShell:

```powershell
$env:DB_TEST_URL      = "jdbc:postgresql://localhost:5433/mongui_val_test"
$env:DB_TEST_USER     = "mongui_val"
$env:DB_TEST_PASSWORD = "cambiar-esta-clave-val"
# Solo para arrancar la app a mano (sección 6):
$env:DB_URL = $env:DB_TEST_URL; $env:DB_USER = $env:DB_TEST_USER; $env:DB_PASSWORD = $env:DB_TEST_PASSWORD
$env:JWT_SECRET   = "valor-de-32-o-mas-caracteres-0123456789"
$env:TABLE_SECRET = "otro-valor-de-32-o-mas-caracteres-0123"
```

Bash: `export DB_TEST_URL=... DB_TEST_USER=... DB_TEST_PASSWORD=...` (mismos valores).

## 4. Ejecutar las pruebas

```bash
cd backend
./mvnw verify
```

Esperado: 0 omitidas por falta de `DB_TEST_URL`. En la primera conexión Flyway aplica V1..V16 sobre la base vacía y `spring.jpa.hibernate.ddl-auto=validate` compara las 23 entidades con el esquema: si falta o difiere una columna, el contexto no arranca y **todas** las pruebas de integración fallan con `SchemaManagementException` (el mensaje nombra tabla y columna).

### Qué se omite sin `DB_TEST_URL`

Se omiten (no fallan) las clases que heredan de `IntegrationTest` (extensión `RequiresTestDatabase`) y `V9MigrationTest` (`@EnabledIfEnvironmentVariable`):

- Directas: `AuthIntegrationTest`, `FirstAdminInitializerIntegrationTest`, `IdempotencyServiceIntegrationTest`, `TestDatabaseIsolationIntegrationTest`, `UserManagementIntegrationTest`, `V7MigrationTest`, `V8MigrationTest`, `V9MigrationTest`.
- Vía `RoleApiIntegrationTest`: `AccountIntegrationTest`, `CommandIntegrationTest`, `CommandCompleteIntegrationTest`, `InventoryIntegrationTest`, `InventoryUnitsRecipesIntegrationTest`, `ItemCancelIntegrationTest`, `KitchenAlertIntegrationTest`, `KitchenIntegrationTest`, `MenuIntegrationTest`, `NotificationIntegrationTest`, `TableIntegrationTest`.

Son las 233 pruebas omitidas. Necesitan: una base PostgreSQL vacía y desechable, `DB_TEST_URL`/`DB_TEST_USER`/`DB_TEST_PASSWORD`, y que el nombre de la base termine en `_test`.

**Hueco de cobertura:** no existe ninguna prueba de integración para caja, pagos, restaurante, compras/proveedores, costos, informes ni actividad del cajero (V10 a V16 solo se ejercitan con slices/mocks). Por eso la sección 5 son comprobaciones manuales.

Aviso para quien escriba esas pruebas: `IntegrationTest.truncateTables()` vacía **todas** las tablas, incluidas las sembradas por migración (`payment_method` en V10 y `restaurant_profile` en V15); la prueba debe volver a insertarlas.

## 5. Comprobaciones manuales de SQL

Conectar a la base de validación (`psql -h localhost -p 5433 -U mongui_val mongui_val_test`) tras arrancar la app o tras `./mvnw verify` (que deja el esquema migrado, vacío de datos; si necesita datos, créelos con la API o con INSERT manuales como los de abajo).

### 5.1 Flyway llegó a V16

```sql
SELECT version, description, success FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 3;
-- Esperado: 16 | suppliers purchases | t   (y 16 filas con success = t, más ninguna fallida)
SELECT count(*) FROM flyway_schema_history WHERE success;   -- 16
```

### 5.2 Datos mínimos para V16

```sql
INSERT INTO app_user (username, full_name, password_hash, role, created_at)
  VALUES ('val', 'Validacion', 'x', 'ADMIN', now());
INSERT INTO supplier (name, tax_id, created_at, updated_at, updated_by)
  VALUES ('Prov A', '900', now(), now(), 1);
INSERT INTO inventory_item (name, unit, created_at) VALUES ('Papa', 'g', now());  -- item_type/unit_type con DEFAULT
```

(`unit_type` toma el DEFAULT `UNIT`, con el que `ck_inventory_item_unit_label` acepta cualquier `unit`. Para probar un artículo en gramos use `unit_type='GRAM', unit='g'`.)

```sql
INSERT INTO purchase (supplier_id, purchase_date, status, total, created_at, created_by, updated_at, received_at, received_by)
  VALUES (1, current_date, 'RECEIVED', 1000, now(), 1, now(), now(), 1);
INSERT INTO purchase_line (purchase_id, line_number, inventory_item_id, quantity, unit_label, base_quantity, unit_cost, subtotal)
  VALUES (1, 1, 1, 1, 'kg', 1000, 1, 1000);
```

### 5.3 Doble recepción (`uq_movement_purchase_line`)

```sql
INSERT INTO inventory_movement (inventory_item_id, type, quantity_change, quantity_after, user_id, created_at,
    reason_code, purchase_id, purchase_line_id, supplier_id, unit_cost, line_cost)
  VALUES (1, 'ENTRY', 1000, 1000, 1, now(), 'PURCHASE', 1, 1, 1, 1, 1000);   -- OK
-- Repetir exactamente el INSERT anterior:
-- Esperado: ERROR duplicate key value violates unique constraint "uq_movement_purchase_line"
```

### 5.4 `ck_purchase_status_marks`

```sql
-- Recibida sin received_by: debe fallar
INSERT INTO purchase (supplier_id, purchase_date, status, total, created_at, created_by, updated_at, received_at)
  VALUES (1, current_date, 'RECEIVED', 0, now(), 1, now(), now());
-- Esperado: ERROR new row for relation "purchase" violates check constraint "ck_purchase_status_marks"
-- Borrador con marcas: debe fallar
INSERT INTO purchase (supplier_id, purchase_date, status, total, created_at, created_by, updated_at, cancelled_at, cancelled_by)
  VALUES (1, current_date, 'DRAFT', 0, now(), 1, now(), now(), 1);   -- ERROR igual
-- Borrador limpio: debe pasar
INSERT INTO purchase (supplier_id, purchase_date, status, total, created_at, created_by, updated_at)
  VALUES (1, current_date, 'DRAFT', 0, now(), 1, now());
```

Comprobar también `uq_purchase_supplier_document`: dos compras no canceladas del mismo proveedor con `document_number` igual (mayúsculas/minúsculas distintas) deben chocar; una cancelada no cuenta.

### 5.5 `ck_movement_purchase_trace`

```sql
-- Traza parcial (solo purchase_id): debe fallar
INSERT INTO inventory_movement (inventory_item_id, type, quantity_change, quantity_after, user_id, created_at, reason_code, purchase_id)
  VALUES (1, 'ENTRY', 1, 1, 1, now(), 'PURCHASE', 1);
-- Traza completa con type='EXIT' o reason_code='OTHER': debe fallar
-- Sin traza y movimiento manual normal (ENTRY/OTHER, todo nulo): debe pasar
```

### 5.6 Consulta de costos (`DISTINCT ON`, `JdbcCostQueries`)

```sql
select distinct on (pl.inventory_item_id)
       pl.inventory_item_id, p.id, p.received_at, pl.unit_cost, pl.quantity, pl.base_quantity
from purchase_line pl
join purchase p on p.id = pl.purchase_id
where p.status = 'RECEIVED' and pl.base_quantity > 0 and pl.unit_cost > 0
order by pl.inventory_item_id, p.received_at desc, p.id desc;
```

Con dos compras recibidas del mismo artículo (distinto `received_at`) debe devolver **una fila por artículo**, la más reciente. Una compra `DRAFT` o `CANCELLED` no debe aparecer.

### 5.7 Informes y actividad del cajero

Ejecutar a mano (con datos de pago) las consultas de `JdbcReportQueries` (`methodTotals` con `having m.active or count(x.pid) > 0`, `topProducts`, `kitchenTimes` con `extract(epoch ...)/60.0`) y `JdbcCashierActivityQueries` sustituyendo `?` por valores; deben ejecutar sin error de tipos ni de `GROUP BY`. Alternativa: arrancar la app (sección 6) y llamar a los endpoints de informes con un token de ADMIN.

## 6. Arranque real de la aplicación (opcional)

```bash
cd backend && ./mvnw spring-boot:run     # con DB_URL/DB_USER/DB_PASSWORD del bloque de la sección 3
```

El log debe mostrar `Successfully applied 16 migrations` y `Schema "public" is up to date` en reinicios. Con `ADMIN_*` definidas (perfil prod) o el inicializador del primer admin se obtiene un usuario para probar `/api/...`.

## 7. Desmontaje

```bash
psql -h localhost -p 5433 -U postgres -c "DROP DATABASE mongui_val_test;" -c "DROP ROLE mongui_val;"
docker rm -f mongui-pg-val        # si se usó contenedor
```

PowerShell: `Remove-Item Env:DB_TEST_URL,Env:DB_TEST_USER,Env:DB_TEST_PASSWORD,Env:DB_URL,Env:DB_USER,Env:DB_PASSWORD,Env:JWT_SECRET,Env:TABLE_SECRET`. No dejar la clave de validación en `backend/.env`.

---

# Qué requiere base real

Cada riesgo sigue sin verificarse hasta que se ejecute la prueba o comprobación indicada.

| # | Riesgo no verificado | Prueba o comprobación que lo demuestra |
|---|---|---|
| 1 | Las 16 migraciones aplican en orden sobre una base limpia (dependencias de FK, nombres de constraints en los `DROP` de V12, `GENERATED ... IDENTITY`, funciones `$$` de V6). | `./mvnw verify` con `DB_TEST_URL`; sección 5.1 (16 filas `success`). `V7MigrationTest`, `V8MigrationTest`, `V9MigrationTest` cubren V7 a V9. |
| 2 | Las entidades JPA coinciden con el esquema final (`ddl-auto=validate`: tipos, nombres, nulabilidad), sobre todo `Short id` y `byte[]` en V15, `Instant` en `timestamptz`, `numeric(14,3)`. | Arranque del contexto en cualquier `*IntegrationTest`; sección 6. |
| 3 | V10 a V16 no tienen ninguna prueba de integración (caja, pagos, perfil, compras, costos, informes). | Escribir pruebas `IntegrationTest` para esos módulos (hoy solo hay slices/mocks) o las comprobaciones 5.2 a 5.7. |
| 4 | Doble recepción de una compra (índice único parcial `uq_movement_purchase_line`) y bloqueo `FOR UPDATE` de `PurchaseRepository.lockById`. | 5.3; prueba de concurrencia de recepción (dos hilos) contra PostgreSQL. |
| 5 | `ck_purchase_status_marks`, `ck_movement_purchase_trace`, `uq_purchase_supplier_document` aceptan el flujo real de la aplicación (recibir, cancelar) y rechazan lo inválido. | 5.4 y 5.5; luego flujo completo por API (crear borrador, recibir, cancelar). |
| 6 | `DISTINCT ON` de `JdbcCostQueries` (último costo recibido por artículo). | 5.6. |
| 7 | SQL de `JdbcReportQueries` y `JdbcCashierActivityQueries` (agrupaciones, `extract(epoch ...)`, `limit ? offset ?`, `in (?,?,...)`). | 5.7. |
| 8 | Consultas nativas de caja (`sumCashPayments`, `sumCashPaymentsBySession`: suma `numeric` convertida a `long`). | Prueba de integración de cierre de caja con pagos en efectivo. |
| 9 | Las pruebas de integración vacían los datos sembrados (`payment_method`, `restaurant_profile`); una prueba de cobro/perfil fallaría por datos, no por código. | Reinsertar las filas en el `@BeforeEach` de esas pruebas nuevas. |
| 10 | Flyway en producción: `clean-disabled: true`, `ddl-auto: validate` y arranque con un rol con permisos DDL. | Sección 6 con perfil `prod` y rol propietario de una base vacía. |

## Autorización y entorno que debe dar el propietario

1. Una instancia PostgreSQL 15/16 **desechable** (servicio local en un puerto distinto, o contenedor Docker que el propietario arranque), con un superusuario o un rol con `CREATEDB`/`CREATEROLE`.
2. Autorización explícita para: crear el rol `mongui_val` y la base `mongui_val_test`; ejecutar Flyway (`clean` + `migrate`) y `TRUNCATE ... CASCADE` sobre **esa** base; y exportar `DB_TEST_URL`, `DB_TEST_USER`, `DB_TEST_PASSWORD` en la sesión del agente.
3. Confirmación de que la instancia **no** contiene `mongui_dev` ni datos reales (el guard solo protege por nombre `_test`).
4. Permiso para ejecutar `./mvnw verify` (descarga dependencias Maven) y, opcionalmente, para arrancar la aplicación en ese puerto.
5. Al terminar, autorización para ejecutar el desmontaje de la sección 7.
