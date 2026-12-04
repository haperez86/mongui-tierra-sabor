# 19 · Fase 3: Inventario maestro y vinculación con el menú (contrato y comportamiento)

Contrato implementado en la Fase 3. Donde difiere de `docs/06` §6, manda este documento. **La Fase 4A (`docs/20`) amplía y reemplaza parte de este contrato:** los movimientos exigen `reasonCode`, admiten unidades y presentaciones, y el conteo físico se envía con `expectedBefore` y `counted` (con `409 COUNT_STALE`) en lugar de `quantity`; donde difieran, manda `docs/20`. Errores en `ProblemDetail` con la propiedad `code`. Todo el inventario es **solo ADMIN**.

## Cambio de alcance (2026-12-04)

La Fase 3 nació como "control de existencias por producto del menú" (`track_stock`). El dueño aclaró que **inventario y menú son módulos distintos**: el inventario es el catálogo maestro de artículos e insumos; el menú publica productos y los vincula de forma opcional. Esto cambia las reglas RC-01, RC-02 y RC-03 de `docs/01` (inventario por producto vendible, sin recetas, sin ingredientes).

**Por qué.** Con el modelo anterior, registrar un ingrediente obligaba a inventarle precio y categoría, y retirar un producto de la carta bloqueaba las entradas y salidas de su existencia: se mezclaba presentación comercial con control de existencias.

Fuera de esta fase, igual que antes: `SALE`, `SALE_REVERSAL`, descuento automático, **recetas** (Fase 4 o posterior), stock mínimo y alertas, pedidos, cocina, cuentas y pagos.

## Decisiones

1. Cantidades **enteras** en la unidad base del artículo (ver "Unidades base").
2. `ADJUSTMENT` recibe el **conteo físico absoluto** y registra la diferencia con signo.
3. Un artículo **inactivo** bloquea `ENTRY` y `EXIT`, pero admite `ADJUSTMENT`. La publicación o el retiro de un producto del menú **no** bloquea nada del inventario.
4. `Idempotency-Key` es **opcional** en `POST /items/{id}/movements`.
5. Sin stock mínimo ni alertas.
6. Un artículo puede alimentar **varios** productos del menú, `DIRECT` o `DISH`, cada uno con sus unidades por venta.

## Modelo de datos

V6 queda intacta. **V7** (`V7__inventory_master_catalog.sql`) es solo aditiva: no borra tablas, columnas ni filas.

- `inventory_item` (catálogo maestro): `name` (único sin distinguir mayúsculas), `item_type` (`BEVERAGE`, `INGREDIENT`, `SUPPLY`, `OTHER`), `unit_type` (`UNIT`, `GRAM`, `MILLILITER`), `unit`, `active`, `quantity_on_hand` (CHECK 0..1 000 000 000) y `version`. Existe sin producto del menú. `product_id` de V6 se conserva, ahora nulo para artículos nuevos, y **está deprecado**.
- `product` (menú): gana `inventory_item_id` (nulo = "no controlado"; FK) y `units_per_sale` (entero 1..1 000 000, por defecto 1, en la unidad base del artículo). `active` significa solo "publicado". `track_stock` de V6 se conserva pero **está deprecado**: el código ya no lo lee ni lo escribe.
- `inventory_movement`: sin cambios. `type` (`ENTRY`, `EXIT`, `ADJUSTMENT`), `quantity_change` con signo, `quantity_after`, `reason` (≤ 120; obligatorio en `ADJUSTMENT` por CHECK), `user_id`, `created_at`. **Inmutable**: un trigger rechaza `UPDATE` y `DELETE`. Cuelga de `inventory_item.id`, así que el historial de V6 se conserva intacto.

**Relleno de V7.** Los artículos de V6 toman nombre y estado de su producto, `item_type = OTHER` y `unit_type = UNIT`. Solo los productos con `track_stock` quedan vinculados a su artículo, con `units_per_sale = 1`. Como los nombres de producto ya eran únicos sin distinguir mayúsculas y cada artículo tenía un producto, copiarlos no puede producir duplicados; `V7MigrationTest` lo comprueba sobre datos de V6 en un esquema aislado (productos con y sin control, uno retirado, uno con el control apagado y un movimiento).

## Unidades base

| `unit_type` | Qué cuenta el entero | Etiqueta |
|---|---|---|
| `UNIT` | Unidades contables | Libre, obligatoria (≤ 20): "botella", "porción" |
| `GRAM` | Gramos (1 kg = 1000) | Fija: `g` |
| `MILLILITER` | Mililitros (1 l = 1000) | Fija: `ml` |

- Topes: 1 000 000 por movimiento (una tonelada o 1000 litros) y 1 000 000 000 de existencia.
- `unit_type` solo cambia mientras el artículo no tiene movimientos: con historial, los números ya cuentan otra cosa (`409 UNIT_TYPE_LOCKED`). La etiqueta de `UNIT` se puede editar siempre.
- Las recetas futuras y `units_per_sale` usan este mismo entero base (por ejemplo, "Copa de ron" = 60 ml del artículo "Ron" en mililitros). La pantalla muestra la unidad base; un ayudante para teclear kg o l puede venir después.

## Endpoints (todo ADMIN, bajo `/api/v1/inventory`)

| Endpoint | Notas |
|---|---|
| `GET /items` | `?type=&active=`. `{id, name, itemType, unitType, unit, active, quantityOnHand, linkedProductCount}`, por nombre. |
| `POST /items` | `{name ≤60, itemType, unitType, unit}`. `201`; nace con existencia 0 (el saldo inicial es una entrada). `409 DUPLICATE` si el nombre existe. Con `GRAM` y `MILLILITER`, `unit` se ignora. |
| `PATCH /items/{id}` | Mismo cuerpo. `409 DUPLICATE`, `409 UNIT_TYPE_LOCKED`. |
| `PATCH /items/{id}/active` | `{active}`. Los artículos no se borran. |
| `POST /items/{id}/movements` | `{type, quantity, reason}`. Cabecera opcional `Idempotency-Key` (≤ 80). |
| `GET /movements` | `?itemId=&from=&to=&page=&size=` (tamaño máximo 100), más recientes primero. |
| `GET /product-links` | `{productId, productName, inventoryItemId, inventoryItemName, unitsPerSale}`. |
| `PUT /product-links/{productId}` | `{inventoryItemId, unitsPerSale}`. |
| `DELETE /product-links/{productId}` | `204`; sin vinculación previa tampoco falla. |

Se eliminaron `GET /inventory`, `PUT /inventory/{productId}/control` y las rutas de movimientos por producto. Los tipos `SALE`/`SALE_REVERSAL` se rechazan con `400`. Los DTO de producto (todos los perfiles) **no cambian**: ninguno expone existencias, unidad ni vinculación, y cocina sigue sin precio.

## Reglas y errores

| Caso | Respuesta |
|---|---|
| Artículo o producto inexistente | `404` |
| `ENTRY`/`EXIT` sobre un artículo inactivo | `409 ITEM_INACTIVE` |
| `EXIT` mayor que la existencia | `409 INSUFFICIENT_STOCK` (la existencia nunca queda negativa) |
| Vincular a un artículo inactivo | `409 ITEM_INACTIVE` (si el producto ya usa ese artículo, se pueden ajustar las unidades por venta) |
| Cantidad ≤ 0, ajuste sin cambio, tope superado, `unitsPerSale` fuera de 1..1 000 000 | `422` |
| `ADJUSTMENT` sin motivo, nombre vacío, unidad vacía con `UNIT` | `422` |
| Tipo inválido, cantidad nula o decimal, motivo > 120, nombre > 60, unidad > 20 | `400` |
| Misma `Idempotency-Key` con otro cuerpo | `422`; con el mismo cuerpo repite la respuesta con `Idempotency-Replayed: true` |

Un intento fallido no consume la clave de idempotencia. Desvincular conserva el artículo y su historial.

## Concurrencia

Cada operación sobre un artículo (movimiento, edición, activar o desactivar, vincular) toma `SELECT … FOR UPDATE` sobre su fila (`@Lock(PESSIMISTIC_WRITE)` en `lockById`), lee existencia y estado ya bloqueados y escribe en la misma transacción. `@Version` y los CHECK de la base son la red de seguridad. Orden de bloqueos en todo el módulo: **producto y luego artículo** (los movimientos solo bloquean el artículo), así que no hay interbloqueo. `Product` usa `@DynamicUpdate`: editar o retirar un producto con una copia obsoleta no pisa su vinculación.

Pruebas (`InventoryIntegrationTest`): 30 salidas simultáneas de 1 sobre existencia 10 → exactamente 10 `201` y 20 `409 INSUFFICIENT_STOCK`; tres salidas de 8 sobre 10 → solo una; mezcla de entradas, salidas y ajustes con cadena `quantity_after` consistente (toda entrada se acepta); ocho altas simultáneas con el mismo nombre → una sola; ediciones del artículo mientras entran movimientos → todo `200`/`201`; vinculaciones simultáneas de un producto a dos artículos → par (artículo, unidades) coherente; vincular mientras se desactiva el artículo → `200` o `409 ITEM_INACTIVE`, sin bloqueos; edición o retiro de un producto con copia obsoleta → la vinculación sobrevive. Todo `409` de estas pruebas debe ser `INSUFFICIENT_STOCK`: un `409` sin código es un conflicto de `@Version` y las hace fallar.

**Pruebas de mutación** (suite de inventario, 34 pruebas; sin mutar ninguna falla):

| Mutante | Pruebas que fallan |
|---|---|
| a. Quitar `@Lock(PESSIMISTIC_WRITE)` de `InventoryItemRepository.lockById` | 3 (`itemEditsAndMovementsNeverConflict`, `concurrentExitsNeverOversell`, `concurrentMixedMovementsKeepTheLedgerBalanced`). Muerto. `concurrentLargeExits` no falló en esa corrida: es probabilístico y no se cuenta como cobertura. |
| b. `InventoryService.update` lee el artículo sin bloqueo | 1 (`itemEditsAndMovementsNeverConflict`). Muerto. |
| c. Quitar `@DynamicUpdate` de `Product` | 2 (`editingAStaleProductKeepsTheLink`, `retiringAStaleProductKeepsTheLink`). Muerto. |
| d. `ProductLinkService.link` lee el artículo sin bloqueo | **0. Sobrevive.** |

**Mutante d, sin cubrir.** Sin el bloqueo del artículo, vincular y desactivar a la vez puede dejar un producto vinculado a un artículo que se desactivó un instante antes. No rompe ningún invariante de datos (no hay existencias negativas, ni historial alterado, ni vínculo huérfano) y un vínculo a un artículo inactivo ya es un estado válido. Por eso la prueba `linkingWhileDeactivatingNeverFailsOrDeadlocks` solo exige "200 o 409, sin bloqueos" y no detecta la mutación. El bloqueo se mantiene por coherencia con el orden de bloqueos del módulo; la carrera concreta que evita no tiene hoy una prueba que la fije.

## Permisos

`SecurityConfig` exige `ADMIN` en `/api/v1/inventory/**` y el controlador lo repite con `@PreAuthorize`. CASHIER, WAITER y KITCHEN reciben `403` en los nueve endpoints (lectura y escritura) y no cambia nada; sin sesión, `401`.

## Interfaz

- **`/inventario`** (solo ADMIN): lista artículos con contadores (activos, inactivos, agotados), búsqueda y filtros por tipo y estado; tabla en escritorio y tarjetas en pantallas chicas. Acciones: Nuevo artículo, Movimiento, Historial, Editar, Activar o Desactivar. Cantidad en la unidad base ("2500 g") y "usado en N productos del menú". Un artículo inactivo solo ofrece el ajuste.
- **Menú:** el formulario de producto suma "Inventario (opcional)" (artículo y unidades por venta) y el listado marca cada producto como "Controlado" o "No controlado" (solo ADMIN).

## Pruebas

Backend (2026-12-04, `./mvnw.cmd clean verify` contra `mongui_test`, ejecutado por el dueño): `Tests run: 215, Failures: 0, Errors: 0, Skipped: 0`, `BUILD SUCCESS`. Incluye `InventoryIntegrationTest` (34) y `V7MigrationTest` (1).

Frontend: `ng build` sin errores; Vitest, 22 archivos y 176 pruebas; Playwright, 206 pasan y 2 se saltan (ninguna falla).

**Desglose por clase** (reportes de Surefire de esa corrida; todas con 0 failures, 0 errors y 0 skipped):

| Clase | Pruebas |
|---|---|
| `AuthIntegrationTest` | 18 |
| `ActiveUserAuthenticationConverterTest` | 3 |
| `AuthServiceLoginAttemptsTest` | 3 |
| `AuthServiceTimingTest` | 2 |
| `LoginAttemptServiceTest` | 11 |
| `TokenServiceTest` | 2 |
| `InventoryIntegrationTest` | 34 |
| `V7MigrationTest` | 1 |
| `MenuIntegrationTest` | 14 |
| `MenuServiceRulesTest` | 5 |
| `ProdProfileTest` | 6 |
| `CsvWriterTest` | 5 |
| `IdempotencyPurgeTest` | 6 |
| `IdempotencyServiceIntegrationTest` | 9 |
| `UsersApiSecuritySliceTest` | 19 |
| `TestDatabaseGuardTest` | 5 |
| `TestDatabaseIsolationIntegrationTest` | 1 |
| `TableIntegrationTest` | 26 |
| `QrFormatTest` | 2 |
| `TablePassServiceTest` | 10 |
| `TableSecretsTest` | 6 |
| `UserManagementIntegrationTest` | 12 |
| `FirstAdminInitializerIntegrationTest` | 6 |
| `UserServiceRulesTest` | 2 |
| `UserServiceTest` | 7 |
| **Total** | **215** |

**Conciliación con el conteo anterior (207).** La diferencia de +8 se explica por la reescritura de `InventoryIntegrationTest` (+7) y la nueva `V7MigrationTest` (+1). Las 34 pruebas de `InventoryIntegrationTest` **reemplazan** a las de la versión anterior, no se suman a ella. Las demás clases suman 180. **Esta reconstrucción es una inferencia, no un dato verificado:** los reportes de Surefire de la corrida de 207 se eliminaron con `clean`, y el valor de 27 pruebas para la versión anterior de `InventoryIntegrationTest` se deduce de 207 − 180.

V7 **no** está aplicada en la base de desarrollo `mongui`.

**Verificaciones ejecutadas por el dueño (2026-12-04, solo lectura sobre `mongui`; yo no tuve acceso a la base):**
- Checksum de V6: `flyway_schema_history` registra versión 6, `checksum = -727103685`, `success = t`. Coincide con el cálculo local de Flyway sobre `V6__create_inventory.sql` (`-727103685`), así que V6 no cambió desde que se aplicó.
- V7 sin aplicar: las últimas versiones registradas son 6, 5 y 4.
- `backend/.env.example`: `DB_PASSWORD` y `JWT_SECRET` vacíos; `DB_URL` y `DB_USER` con valores de desarrollo local no sensibles. Sin secretos. Faltaba `TABLE_SECRET`; el dueño la agregó vacía y el archivo lista ahora `DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` y `TABLE_SECRET`, con las sensibles vacías (dato reportado por el dueño).

## Pendiente

- Aplicar V7 (y V8, de la Fase 4A) en la base de desarrollo `mongui`: requiere autorización explícita (V6 ya está aplicada allí; V7 se aplicaría al reiniciar el backend).
- Eliminar `product_id` y `track_stock` (destructivo): en una migración posterior, cuando ningún código los lea.
- Hecho en la Fase 4A (`docs/20`): recetas, regla de vínculo o receta pero no ambos (`MODE_CONFLICT`), disponibilidad calculada en el menú, stock mínimo y alertas.
- Fase 4B (fuera de alcance de la 4A): descuento automático por ventas (`SALE`/`SALE_REVERSAL`) y qué hacer al vender un producto vinculado a un artículo inactivo.
- Esta fase quedó incluida en el commit de cierre de la Fase 4A.
