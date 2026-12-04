# 20 · Fase 4A: Unidades, presentaciones de compra, recetas, disponibilidad y alertas (diseño)

> **Estado: implementada y validada técnicamente (2026-12-04); los hallazgos H1 y H2 de la revisión independiente están corregidos y validados de forma focalizada; H3 a H5 quedan como seguimiento técnico. Cierre aprobado por el dueño el 2026-12-04: **Fase 4A cerrada**. La Fase 4B queda fuera de alcance.** Los supuestos A1 a A6 y los contratos S15 a S18 siguen siendo los aprobados; las decisiones adicionales de la implementación están separadas en §16.2 y los resultados de la validación en §16.1, §16.4 y §16.5. Cerrada la fase, este documento describe el contrato implementado, igual que `docs/19`.

Parte de `docs/19` (inventario maestro y vinculación) y de `docs/03`. Donde difiera de `docs/03` o `docs/06`, manda este documento una vez aprobado. Todo el inventario sigue siendo **solo ADMIN**, salvo la disponibilidad de la carta (ver §8).

## 1. Alcance

| | Fase 4A (este documento) | Fase 4B (después) |
|---|---|---|
| Unidades de entrada, conversiones y presentaciones de compra | Sí | |
| Motivos de movimiento (catálogo) | Sí | |
| Mínimo por artículo y alertas de bajo inventario | Sí | |
| Modo de inventario del producto (`NONE`, `ITEM`, `RECIPE`) y recetas | Sí | |
| Disponibilidad calculada de la carta (agotados) | Sí | |
| Descuento automático al enviar la comanda, reposición al cancelar, bloqueo de la comanda | | Sí, cuando existan E4 y E5 |
| Tipos `SALE` y `SALE_REVERSAL` en movimientos | | Sí |

**4A no necesita ventas**: hoy no existen cuentas, comandas ni pagos (épicas E4, E5 y E7 de `docs/07`). Por eso la 4A calcula disponibilidad y guarda recetas, pero **no descuenta ni bloquea nada**. El bloqueo duro de la venta llega con la 4B.

## 2. Decisiones aprobadas

| # | Decisión |
|---|---|
| D1 | Separar 4A (unidades, recetas, disponibilidad y alertas) y 4B (descuento automático al enviar comandas, cuando estén implementadas E4 y E5). |
| D2 | El descuento ocurre **al enviar la comanda a cocina**, no al pagar. Cancelar un plato `PENDING` repone **exactamente lo descontado**, a partir de los **movimientos originales**, nunca de la receta actual. (Se aplica en 4B; la 4A deja el diseño preparado.) |
| D3 | Modos de inventario del producto: `NONE` (No controlado), `ITEM` (Artículo), `RECIPE` (Receta). Son independientes de `product.kind`, que conserva el tipo de venta. |
| D4 | Libra: **500 g** como libra comercial configurada para Monguí. Se muestra la equivalencia en la interfaz, se pueden registrar cantidades reales en gramos y **cambiar la conversión no altera movimientos históricos**. |
| D5 | Sin stock: bloqueo duro. La existencia nunca queda negativa por ventas y se rechaza la operación completa si algún ingrediente no alcanza. (Se aplica en 4B.) |
| D6 | Un producto que dependa de un artículo inactivo no se puede vender. Se muestra como no disponible con motivo "artículo inactivo". |
| D7 | Bajo inventario: mínimo configurable por artículo, opcional. |
| D8 | Motivos de movimiento: catálogo controlado (Compra, Desperdicio, Otro) con detalle libre, separado del tipo de movimiento (entrada, salida, ajuste). |
| D9 | Sin fracciones en artículos `UNIT`. Los consumos parciales se expresan en gramos o mililitros. |
| D10 | Compras por **presentaciones o empaques configurables por artículo**, además de kg, lb y litros: "1 bulto de papa = 50 kg", "1 botella de aceite = 3 litros", "1 paquete de gaseosas = 6 unidades". La existencia se guarda siempre en unidades base enteras. |

## 3. Supuestos aprobados

| # | Supuesto aprobado | Alternativa descartada |
|---|---|---|
| A1 | Una receta puede tener cualquier producto, sea su `kind` `DISH` o `DIRECT` (un cóctel que se vende directo puede tener receta). | Restringir `RECIPE` a `kind = DISH`. |
| A2 | Un ajuste (conteo físico) usa el motivo `OTHER` con detalle obligatorio. La petición envía la cantidad **contada** (`counted`), no una diferencia; el backend calcula la diferencia contra la existencia teórica (R16). El conteo se distingue por el **tipo** `ADJUSTMENT` y por `expectedBefore`, `counted`, `difference` y la existencia final en la respuesta. | Agregar un cuarto motivo "Conteo físico" al catálogo. |
| A3 | `reasonCode` pasa a ser **obligatorio** en `POST /items/{id}/movements`. Cambia el contrato de la Fase 3 (sin otros consumidores que la pantalla de inventario, que se actualiza en esta fase). | Opcional, con `OTHER` por defecto. |
| A4 | Se mantiene el tope de 1 000 000 de unidades base por movimiento. 20 bultos de 50 kg (1 000 000 g) caben; 21 se rechazan. | Subir el tope por movimiento. |
| A5 | Si el producto ya tiene vínculo `ITEM`, definirle receta (y al revés) responde `409 MODE_CONFLICT`: hay que quitar primero el otro modo. No cambia solo. | Reemplazar el modo en silencio. |
| A6 | Rama: `feat/fase-4a-unidades-recetas`, creada desde `feat/fase-3-inventario` (apilada, porque la Fase 3 aún no está en `main`). | Esperar al merge de la Fase 3. |

**Estado:** A1 a A6 aprobados por el dueño el 2026-12-04. A2 se precisó con el contrato de conteo físico (R16 y §8.1), que el 2026-12-04 incorporó `expectedBefore` y `COUNT_STALE` para detectar conteos desactualizados; no cambia ninguna otra decisión. Lo único pendiente es la revisión final del dueño antes de implementar.

## 4. Historias de usuario

- **HU-01 (ADMIN).** Como administrador defino la presentación habitual de compra de un artículo ("bulto de papa = 50 kg") para registrar una compra de "2 bultos" sin hacer la cuenta a mano.
- **HU-02 (ADMIN).** Registro entradas y salidas en kg, lb o litros, o en gramos reales cuando el proveedor entrega otra cosa, y el sistema guarda todo en la unidad base.
- **HU-03 (ADMIN).** Indico el motivo de cada movimiento (compra, desperdicio, otro) con un detalle libre, para saber después cuánto se perdió y cuánto se compró.
- **HU-04 (ADMIN).** Hago un conteo físico: informo cuánto conté y el sistema calcula la diferencia contra la existencia teórica. Veo lo esperado, lo contado, la diferencia y la existencia final, sin que se pierda el historial. Si el inventario cambió mientras contaba, el sistema no aplica un conteo desactualizado: me avisa, me muestra la existencia actual y me pide confirmar de nuevo.
- **HU-05 (ADMIN).** Defino un mínimo por artículo y veo una lista de artículos bajos o agotados.
- **HU-06 (ADMIN).** Armo la receta de un plato con ingredientes del inventario, cantidad por porción y unidad, y la edito cuando cambie.
- **HU-07 (ADMIN).** Elijo para cada producto si no controla inventario, descuenta un artículo o descuenta una receta, y nunca dos a la vez.
- **HU-08 (ADMIN).** Veo cuántas porciones puedo preparar de cada plato y qué ingrediente limita.
- **HU-09 (Mesero, cajero, cocina).** Veo qué platos están agotados y por qué motivo general, sin ver cantidades de inventario.

## 5. Reglas de negocio

- **R1.** Un producto tiene un solo modo: `NONE`, `ITEM` o `RECIPE`.
- **R2.** La existencia y toda cantidad guardada son **enteros en la unidad base** del artículo (g, ml o unidad). Las demás unidades son solo de entrada y de pantalla.
- **R3.** Conversión (ver §6): una cantidad de entrada debe convertirse a un **entero exacto** de unidad base. Si no (por ejemplo `0,0005 kg`), se rechaza. No se redondea nunca.
- **R4.** Los artículos `UNIT` no admiten fracciones (D9). La unidad de entrada solo puede ser la base.
- **R5.** Una unidad de entrada solo es válida si es compatible con el tipo del artículo: peso para `GRAM`, volumen para `MILLILITER`.
- **R6.** Una presentación es un nombre y una cantidad base positiva por artículo. Solo se usa en **entradas**. La cantidad del movimiento es el número de presentaciones (entero ≥ 1) y la base es `número × cantidad base`.
- **R7.** El movimiento guarda **su propia instantánea**: la cantidad base y lo que se tecleó (cantidad y etiqueta, por ejemplo "2 × bulto de papa (50 kg)"). Cambiar o desactivar la presentación, o el factor de la libra, **no altera movimientos pasados**.
- **R8.** Motivos permitidos por tipo: `ENTRY` con `PURCHASE` u `OTHER`; `EXIT` con `WASTE` u `OTHER`; `ADJUSTMENT` con `OTHER` (detalle obligatorio). El motivo es independiente del tipo.
- **R9.** Alerta: solo para artículos activos con `min_stock` definido. Nivel `OUT` si la existencia es 0 y `LOW` si es mayor que 0 y menor o igual al mínimo.
- **R10.** Receta: un producto `RECIPE` tiene al menos 1 y como máximo 30 líneas, sin artículos repetidos; cada línea tiene una cantidad base entera positiva (tope 1 000 000) por porción. No se pueden guardar artículos inactivos en una receta nueva o editada.
- **R11.** Editar o borrar una receta no toca ningún movimiento. Los movimientos de venta (4B) guardan lo descontado de verdad, así que no dependen de la receta de hoy.
- **R12.** Disponibilidad de un producto **publicado**: `NONE` siempre disponible. `ITEM` disponible si el artículo está activo y `existencia ≥ unidades por venta`. `RECIPE` disponible si todos sus artículos están activos y alcanza para **una porción**. Motivos: `ITEM_INACTIVE` (tiene prioridad) y `OUT_OF_STOCK`. Los productos retirados de la carta no se listan.
- **R13.** Porciones posibles (`portions`), calculadas en el momento y **no guardadas**:
  - `NONE`: `portions = null` (sin límite) y `available = true`.
  - `ITEM`: artículo activo, `floor(existencia / unidades por venta)`; artículo inactivo, `0`.
  - `RECIPE` con **algún ingrediente inactivo**: `portions = 0`, `available = false`, `reason = ITEM_INACTIVE` y `limitingItem` es el ingrediente inactivo de menor id, aunque haya existencia de él y de los demás.
  - `RECIPE` con todos los ingredientes activos: mínimo de `floor(existencia / cantidad por línea)` entre sus líneas. `limitingItem` es el artículo con el menor cociente; en un empate, el de menor id.
  - **Coherencia:** `available = true` si y solo si `portions` es `null` o `portions ≥ 1`. `reason` solo viene con `available = false`: `ITEM_INACTIVE` si hay un artículo inactivo y `OUT_OF_STOCK` si falta existencia.
- **R14.** Publicar o retirar un producto del menú nunca bloquea entradas ni salidas del inventario (regla de la Fase 3, se mantiene).
- **R15.** En 4A la disponibilidad **informa**; no bloquea ninguna operación, porque aún no hay ventas.
- **R16.** Conteo físico (`ADJUSTMENT`) con control de concurrencia. La petición envía `expectedBefore`, la existencia teórica que el administrador veía al contar, y `counted`, la cantidad física **contada** (ambas absolutas, enteras, mayores o iguales que 0, en base o en la misma unidad compatible `unit`), nunca una diferencia. El backend, en una sola transacción:
  1. Valida formato y rangos (R17), sin bloquear.
  2. **Bloquea el artículo** y lee su existencia actual.
  3. Compara la existencia actual con `expectedBefore`. Si **no coinciden**, responde `409 COUNT_STALE` con la existencia actual (`currentQuantity`, en base) y **no registra ningún movimiento ni consume la `Idempotency-Key`**.
  4. Si coinciden, calcula `difference = counted − expectedBefore` y registra un movimiento con `quantity_change = difference` y `quantity_after = counted`.
  - `COUNT_STALE` se evalúa antes que la regla de diferencia 0: un conteo desactualizado nunca se compara con la existencia nueva.
  - Con coincidencia, si `difference = 0` se rechaza (`422`: no hay nada que ajustar).
  - Un reintento con la misma `Idempotency-Key` después de un éxito devuelve el resultado guardado y no vuelve a comparar (por eso no da `COUNT_STALE`).
  - Tras un `COUNT_STALE`, el cliente confirma de nuevo con una **clave nueva**.
  - `counted` puede ser 0 y no puede superar 1 000 000 000 en base.
  - El motivo es `reasonCode = OTHER` y el detalle `reason` es obligatorio (1 a 120 caracteres).
  - `counted` y `expectedBefore` solo existen en `ADJUSTMENT`; `quantity` solo en `ENTRY` y `EXIT`. Mandar el campo del otro tipo responde `422 FIELD_NOT_ALLOWED`. En un `ADJUSTMENT`, `expectedBefore` es obligatorio (`422` si falta).
  - Un artículo inactivo admite el conteo (regla de la Fase 3).
  - La existencia teórica es la del sistema; el conteo físico es lo que se registró al contar. Los dos quedan guardados y se distinguen en la respuesta.
- **R17.** Sin desbordes. Toda cantidad se lee como decimal exacto (nunca como `double`) y se valida en este orden, **antes de multiplicar**:
  1. Cantidad positiva (o `counted` y `expectedBefore` mayores o iguales que 0), con a lo sumo 3 decimales y a lo sumo 11 dígitos enteros (cabe en `numeric(14,3)`).
  2. Conversión a base con `BigDecimal`: el resultado debe ser entero (`longValueExact`) y no superar el tope que corresponde al campo: 1 000 000 en movimientos, líneas de receta y presentaciones; 1 000 000 000 en `counted` y en el mínimo.
  3. Presentaciones: el número de presentaciones es un entero mayor o igual que 1 y **no mayor que `floor(1 000 000 / base_quantity)`**. Solo entonces se calcula `número × base_quantity`, con `Math.multiplyExact`.
  4. La nueva existencia `existencia + cambio` se compara con 1 000 000 000 con aritmética exacta.
  Cualquier valor fuera de rango responde `422 QUANTITY_OUT_OF_RANGE` e indica el máximo permitido. Nunca produce un número negativo ni un desbordamiento silencioso. Un número de JSON que no cabe en el tipo (por ejemplo `1e30` o un entero de 30 dígitos) responde `422 QUANTITY_OUT_OF_RANGE`, no `500`. Un valor que no es un número responde `400`.

## 6. Unidades y conversiones

| Unidad de entrada | Equivale a | Artículos que la aceptan |
|---|---|---|
| `G` | 1 g | `GRAM` |
| `KG` | 1000 g | `GRAM` |
| `LB` | **500 g** (configurable: `mongui.inventory.pound-grams`, por defecto `500`) | `GRAM` |
| `ML` | 1 ml | `MILLILITER` |
| `L` | 1000 ml | `MILLILITER` |
| `UNIT` | 1 unidad | `UNIT` |

- La libra de 500 g es la convención comercial que Monguí elige (D4). La interfaz la muestra siempre como "1 lb = 500 g". Para un proveedor con otra presentación, se registra en gramos reales.
- Cantidades de entrada: hasta 3 decimales, solo si el resultado en base es un entero (R3). Ejemplos: `0,25 lb = 125 g` válido; `0,001 lb = 0,5 g` inválido. Los rangos y los desbordes se validan según R17.
- Sin `unit` en la petición, la cantidad se toma **en la unidad base** y debe ser un entero (como en la Fase 3).
- Cambiar `pound-grams` afecta solo las cantidades nuevas: los movimientos ya guardan su base (R7).

## 7. Modelo de dominio (migración V8, solo aditiva)

**`inventory_item`** (sin cambios en columnas existentes)
- `+ min_stock bigint NULL`, CHECK `0 ≤ min_stock ≤ 1 000 000 000`, en la unidad base.

**`inventory_item_presentation`** (nueva)
- `id`, `inventory_item_id` (FK), `name` (≤ 40, no vacío), `base_quantity bigint` (CHECK `> 0` y `≤ 1 000 000`), `active boolean`, `created_at`.
- Único `(inventory_item_id, lower(name))`. No se borra: se desactiva.

**`inventory_movement`** (historial inmutable; el trigger no cambia)
- `+ reason_code varchar(10) NOT NULL DEFAULT 'OTHER'`, CHECK `IN ('PURCHASE','WASTE','OTHER')`. Los movimientos de la Fase 3 quedan con `OTHER`: agregar la columna no dispara el trigger de inmutabilidad porque no actualiza filas.
- `+ input_quantity numeric(14,3) NULL` y `+ input_label varchar(80) NULL`: lo tecleado, como instantánea. CHECK: ambos nulos o ambos presentes.
- CHECK de combinación tipo y motivo (R8). Las filas viejas cumplen (`OTHER`).
- Los tipos `SALE` y `SALE_REVERSAL` y `command_item_id` **no** se tocan en 4A.

**`product`** (V6 y V7 intactas)
- `+ stock_mode varchar(10) NOT NULL DEFAULT 'NONE'`, CHECK `IN ('NONE','ITEM','RECIPE')`.
- CHECK `(stock_mode = 'ITEM') = (inventory_item_id IS NOT NULL)`.
- `UNIQUE (id, stock_mode)`, para el FK compuesto de recetas.
- Relleno: los productos con `inventory_item_id` quedan en `ITEM`, el resto en `NONE`. `units_per_sale` y `inventory_item_id` se conservan.

**`recipe_line`** (nueva)
- `id`, `product_id`, `product_mode varchar(10) NOT NULL DEFAULT 'RECIPE'` con CHECK `= 'RECIPE'`, `inventory_item_id` (FK), `quantity bigint` (CHECK `> 0` y `≤ 1 000 000`), `position`.
- FK compuesto `(product_id, product_mode)` → `product (id, stock_mode)`: un producto que no está en modo `RECIPE` no puede tener líneas, y uno con líneas no puede cambiar de modo. Refuerza R1 en la base.
- Único `(product_id, inventory_item_id)`.
- Orden de escritura del servicio: para crear, primero el modo `RECIPE` y luego las líneas; para borrar, primero las líneas y luego el modo `NONE`.

Cada producto `RECIPE` con su `kind` sigue pudiendo ser `DISH` o `DIRECT` (A1).

## 8. Contratos API

Todo `ADMIN` bajo `/api/v1`, salvo `GET /menu/availability`. Errores en `ProblemDetail` con `code`.

**Convención de medida.** Donde hay una cantidad, el cuerpo lleva `quantity` (número) y `unit` opcional (`G`, `KG`, `LB`, `ML`, `L`, `UNIT`). En un conteo físico los campos son `expectedBefore` y `counted`, ambos en la misma `unit` (ver §8.1). Sin `unit`, la cantidad está en la unidad base y debe ser entera (un decimal sin `unit` responde `400`).

| Endpoint | Notas |
|---|---|
| `GET /inventory/units` | Unidades con su factor y la equivalencia de la libra, para mostrarla en pantalla. |
| `PATCH /inventory/items/{id}` y `POST /inventory/items` | Ganan `minStock` y `minStockUnit` opcionales. Las respuestas ganan `minStock` y `lowLevel` (`null`, `LOW`, `OUT`). |
| `GET /inventory/items/{id}/presentations` | Presentaciones del artículo. |
| `POST /inventory/items/{id}/presentations` | `{ "name":"bulto de papa", "quantity":50, "unit":"KG" }`. `201`. La cantidad base resultante debe estar entre 1 y 1 000 000 (R17). |
| `PATCH /inventory/items/{id}/presentations/{pid}` | Mismo cuerpo. No altera movimientos (R7). |
| `PATCH /inventory/items/{id}/presentations/{pid}/active` | `{ "active": false }`. |
| `POST /inventory/items/{id}/movements` | Entradas, salidas y **conteos físicos**. Campos por tipo, respuesta y ejemplos en §8.1. `Idempotency-Key` como hasta ahora. |
| `GET /inventory/alerts` | `{ itemId, name, quantityOnHand, minStock, level }` para artículos activos bajo su mínimo. |
| `GET /inventory/recipes` | Resumen por producto con receta: `{ productId, productName, ingredientCount }`. |
| `GET /inventory/recipes/{productId}` | `{ lines:[{ inventoryItemId, itemName, quantity, unit, displayQuantity }] }`. |
| `PUT /inventory/recipes/{productId}` | Reemplaza la receta completa: `{ "lines":[{ "inventoryItemId":3, "quantity":150, "unit":"G" }] }`. Deja el producto en modo `RECIPE`. |
| `DELETE /inventory/recipes/{productId}` | Borra la receta y deja el producto en `NONE`. Sin receta tampoco falla. |
| `PUT /inventory/product-links/{productId}` | Sin cambios de forma. Deja el producto en `ITEM`; `409 MODE_CONFLICT` si el producto está en `RECIPE`. `DELETE` lo deja en `NONE`. |
| `GET /menu/availability` | **ADMIN, CASHIER, WAITER y KITCHEN.** `{ productId, available, reason }` de los productos publicados, **sin cantidades**. |
| `GET /inventory/availability` | **ADMIN.** Además de lo anterior: `portions` (entero ≥ 0, o `null` en `NONE`) y `limitingItem` (`{ itemId, name }` o `null`), según R13. Con un ingrediente inactivo devuelve `portions = 0`, `available = false`, `reason = ITEM_INACTIVE` y ese ingrediente como `limitingItem`. |

Los DTO de producto de todos los perfiles **no cambian**: ninguno expone existencias, modo ni receta. Cocina sigue sin precio.

### 8.1 Movimientos y conteo físico

`POST /inventory/items/{id}/movements`. Cabecera `Idempotency-Key` opcional (≤ 80).

| Tipo | Campos de la petición |
|---|---|
| `ENTRY` | `type`, `quantity`, `unit?` o `presentationId?`, `reasonCode` (`PURCHASE` u `OTHER`), `reason?` |
| `EXIT` | `type`, `quantity`, `unit?`, `reasonCode` (`WASTE` u `OTHER`), `reason?` |
| `ADJUSTMENT` | `type`, **`expectedBefore`**, **`counted`**, `unit?` (aplica a ambos), `reasonCode = OTHER`, `reason` **obligatorio** |

- Con `presentationId` (solo `ENTRY`), `quantity` es el número de presentaciones y `unit` no se admite (R6 y R17).
- **Respuesta de cualquier movimiento:** `id`, `itemId`, `itemName`, `type`, `quantityChange` (con signo, en base), `quantityAfter`, `reasonCode`, `reason`, `inputQuantity`, `inputLabel`, `userId`, `userName`, `createdAt`.
- **Respuesta de un `ADJUSTMENT`:** suma `expectedBefore` (el valor que envió el cliente, ya confirmado contra la existencia bajo bloqueo), `counted`, `difference` (`counted − expectedBefore`, igual a `quantityChange`) y la existencia final, que es `quantityAfter` (igual a `counted`). Los cuatro valores van en la unidad base. `inputQuantity` e `inputLabel` conservan lo que se tecleó.

**Ejemplo.** "Arroz" (g) con existencia teórica de 5000 g. La pantalla muestra 5 kg y el administrador cuenta 4,2 kg:

```json
{ "type": "ADJUSTMENT", "expectedBefore": 5, "counted": 4.2, "unit": "KG", "reasonCode": "OTHER", "reason": "Conteo físico de cierre" }
```

Con la existencia todavía en 5000 g, responde `201`: `expectedBefore: 5000`, `counted: 4200`, `difference: -800`, `quantityAfter: 4200`, `quantityChange: -800`, `inputQuantity: 4.2`, `inputLabel: "kg"`.

**Conteo desactualizado.** Si antes de guardar alguien registró una salida de 1000 g, la existencia actual es 4000 g y la misma petición responde `409`, sin registrar nada:

```json
{ "status": 409, "code": "COUNT_STALE", "detail": "El inventario cambió mientras contabas.", "currentQuantity": 4000, "expectedBefore": 5000 }
```

`currentQuantity` y `expectedBefore` van en la unidad base. La pantalla usa `currentQuantity` para actualizar la existencia teórica y pedir una nueva confirmación (§13).

**Validaciones del conteo** (R16 y R17):

| Caso | Respuesta |
|---|---|
| `counted` o `expectedBefore` ausente | `422` |
| `quantity` en un `ADJUSTMENT`, o `counted` o `expectedBefore` en `ENTRY` o `EXIT` | `422 FIELD_NOT_ALLOWED` |
| `expectedBefore` distinto de la existencia actual | `409 COUNT_STALE` con `currentQuantity`; no registra ningún movimiento ni consume la clave |
| `expectedBefore` igual a la existencia actual y `counted` igual a `expectedBefore` (`difference = 0`) | `422` |
| `reasonCode` distinto de `OTHER`, o `reason` vacío o de más de 120 caracteres | `422` |
| `counted` o `expectedBefore` decimal sin `unit` | `400` |
| `counted` o `expectedBefore` fuera de rango o no exacto en base | `422 QUANTITY_OUT_OF_RANGE` o `422 QUANTITY_NOT_EXACT` |
| Artículo inactivo | Se admite |

**Errores nuevos**

| Caso | Respuesta |
|---|---|
| Unidad incompatible con el artículo (R5) o fracción en `UNIT` (R4) | `422 UNIT_INCOMPATIBLE` |
| Cantidad no exacta en la base (R3) | `422 QUANTITY_NOT_EXACT` |
| Presentación inexistente o de otro artículo | `404` |
| Presentación inactiva | `409 PRESENTATION_INACTIVE` |
| Nombre de presentación repetido en el artículo | `409 DUPLICATE` |
| `reasonCode` ausente, inválido o no permitido para el tipo (R8) | `400` si es inválido o ausente; `422` si no corresponde al tipo |
| Receta vacía o con más de 30 líneas | `422 RECIPE_INVALID` |
| Ingrediente repetido en la receta | `422 RECIPE_INVALID` |
| Artículo inactivo en una receta nueva o editada | `409 ITEM_INACTIVE` |
| Producto con otro modo (A5) | `409 MODE_CONFLICT` |
| Mínimo negativo o sobre el tope | `422` |
| Cantidad fuera de rango o que desborda al multiplicar (R17), incluidos `1e30` y enteros de más de 18 dígitos | `422 QUANTITY_OUT_OF_RANGE` |
| Campo del tipo equivocado (`counted` o `expectedBefore` fuera de `ADJUSTMENT`, `quantity` dentro de un `ADJUSTMENT`) | `422 FIELD_NOT_ALLOWED` |
| Conteo físico con `expectedBefore` distinto de la existencia actual | `409 COUNT_STALE`, con `currentQuantity` y `expectedBefore` en base |

Se mantienen todos los errores de la Fase 3 (`DUPLICATE`, `ITEM_INACTIVE`, `INSUFFICIENT_STOCK`, `UNIT_TYPE_LOCKED`, `422` de cantidad y motivo, `404`).

## 9. Transacciones, concurrencia e idempotencia

- **Orden de bloqueos** (el mismo que usará la 4B): cuenta, producto y luego artículos **en orden ascendente de id**. Los movimientos siguen bloqueando solo el artículo.
- **`PUT /recipes/{productId}`:** bloquea el producto (`FOR UPDATE`), luego los artículos de las líneas en orden ascendente, valida que estén activos, reemplaza las líneas y el modo en una sola transacción. Dos `PUT` simultáneos sobre el mismo producto se serializan: queda una receta completa, nunca una mezcla.
- **Vincular y definir receta a la vez:** ambos bloquean el producto primero. Gana uno y el otro recibe `409 MODE_CONFLICT`; el FK compuesto es la red de seguridad.
- **Edición de presentación y movimiento:** el movimiento guarda su instantánea (R7), así que no hay carrera con el historial.
- **Conversiones:** puras, sin estado compartido. El factor de la libra se lee de la configuración al arrancar.
- **Idempotencia:** `Idempotency-Key` en los movimientos funciona como hoy. El cuerpo incluye ahora `unit`, `presentationId`, `reasonCode`, `expectedBefore` y `counted`, y entran en la comparación de la clave. Un `COUNT_STALE` no consume la clave.
- **Conteo físico:** el artículo se bloquea (`FOR UPDATE`), se lee su existencia actual y se compara con `expectedBefore`; la comparación, la diferencia y el movimiento ocurren en la misma transacción. Si entró algún movimiento entre que el administrador vio la existencia y que envió el conteo, responde `409 COUNT_STALE` y no escribe nada. De varios conteos simultáneos con el mismo `expectedBefore` solo se registra uno: los demás ven la existencia nueva y reciben `COUNT_STALE`. La cadena de `quantity_after` no se corta.
- `@Version` y los CHECK siguen como red de seguridad. Un `409` sin `code` seguirá siendo un conflicto de versión y hará fallar las pruebas.

## 10. Preparación para la 4B (no se construye ahora)

- La 4B agrega los tipos `SALE` y `SALE_REVERSAL`, `command_item_id` en movimientos y la clave única `(command_item_id, inventory_item_id, type)` (cambia la de `docs/03`, que no sirve para un plato con varios ingredientes).
- La reposición (D2) leerá los movimientos `SALE` originales de la línea y los invertirá, sin mirar la receta actual.
- El bloqueo duro (D5) rechaza toda la comanda si algún artículo no alcanza, con el artículo y lo que falta en el error. Un producto con un artículo inactivo se rechaza con `ITEM_INACTIVE` (D6).
- La demanda de una comanda se **suma por artículo** antes de verificar, para que dos platos que comparten ingrediente no se aprueben cada uno por separado.

## 11. Migración V8 y datos existentes

- **V8 es solo aditiva.** No borra ni reescribe filas del historial. El único `UPDATE` es el relleno de `product.stock_mode` en `product`, que no tiene trigger de inmutabilidad.
- **Productos actuales:** los que hoy no tienen vínculo quedan `NONE` (sin cambio de comportamiento) y los vinculados por la Fase 3 quedan `ITEM`.
- **`mongui`:** hoy V7 no está aplicada y no hay productos vinculados. Al aplicarse V7 y V8, todos los productos quedan `NONE`.
- **Movimientos de la Fase 3:** `reason_code = 'OTHER'` y sin lo tecleado (`input_quantity` y `input_label` nulos).
- `product_id` y `track_stock` siguen deprecados y no se tocan.
- La migración no se aplica a la base de desarrollo hasta que lo autorices explícitamente.

## 12. Plan de pruebas

**Unitarias**
- Conversión de cada unidad, exactitud (R3), fracciones en `UNIT` (R4), compatibilidad (R5), tope del movimiento con presentaciones, libra configurable.
- **Desbordes (R17):** presentaciones con el máximo permitido (`floor(1 000 000 / base_quantity)`) y uno más; `base_quantity` de 1 000 000 con 1 y con 2 presentaciones; número de presentaciones igual a `Long.MAX_VALUE`; cantidades decimales con más de 3 decimales o con 12 dígitos enteros; `1e30` y enteros de 30 dígitos; `counted`, `expectedBefore` y mínimos en el tope y un valor más; existencia en 999 999 999 más una entrada. Ninguno puede dar `500`, un valor negativo ni un movimiento guardado.
- Cálculo de disponibilidad y de porciones con ingredientes compartidos; precedencia `ITEM_INACTIVE` sobre `OUT_OF_STOCK`.

**Integración (`mongui_test`)**
- Movimientos con `unit`, con `presentationId` y sin ninguno (compatibilidad con la Fase 3); instantánea que sobrevive a cambiar o desactivar la presentación y a cambiar el factor de la libra.
- Catálogo de motivos: combinaciones válidas e inválidas por tipo.
- **Conteo físico (R16):**
  - Conteo menor y mayor que la existencia teórica: `expectedBefore`, `counted`, `difference` y `quantityAfter` correctos, y `quantityChange = difference`.
  - Conteo en 0.
  - Conteo en kg y en lb (por ejemplo `4,2 kg` sobre 5000 g da `-800`).
  - Conteo igual a `expectedBefore`, con `expectedBefore` vigente: `422`.
  - `quantity` dentro de un `ADJUSTMENT` y `counted` en `ENTRY` o `EXIT`: `422 FIELD_NOT_ALLOWED`.
  - Sin detalle o con `reasonCode` distinto de `OTHER`: `422`.
  - Artículo inactivo: se admite.
  - `expectedBefore` vigente: se registra, y `expectedBefore` coincide con el `quantityAfter` del movimiento anterior.
  - `expectedBefore` desactualizado (otro movimiento entró antes): `409 COUNT_STALE` con `currentQuantity` correcto, **ningún movimiento nuevo** en el historial, existencia sin cambios y `Idempotency-Key` no consumida.
  - `COUNT_STALE` tiene prioridad sobre la regla de diferencia 0: un conteo igual a la existencia nueva pero con `expectedBefore` viejo da `409`.
  - `expectedBefore` ausente: `422`. `expectedBefore` en `ENTRY` o `EXIT`: `422 FIELD_NOT_ALLOWED`. `expectedBefore` y `counted` en kg con conversión exacta (5 kg y 4,2 kg).
  - Tras un `COUNT_STALE`, repetir con el `expectedBefore` nuevo y otra clave: `201`.
  - Repetir la misma `Idempotency-Key` después de un éxito devuelve el mismo resultado sin duplicar el movimiento, aunque la existencia ya haya cambiado por ese mismo conteo (no da `COUNT_STALE`). El cuerpo incluye `expectedBefore`, `counted` y `unit` en la comparación de la clave.
- **Desbordes (R17):** la misma tabla de la sección anterior, pero a través de la API y comprobando que no se guarda ningún movimiento.
- Mínimo y alertas: `LOW`, `OUT`, artículo inactivo sin alerta, artículo sin mínimo sin alerta.
- Recetas: `PUT` completo, reemplazo, `DELETE`, validaciones (vacía, repetida, más de 30, inactivo), receta que sobrevive a desactivar un artículo y se ve como `ITEM_INACTIVE`.
- Exclusión de modos: `409 MODE_CONFLICT` en ambos sentidos; FK compuesto probado directo en SQL (un producto que no es `RECIPE` no admite líneas, y uno con líneas no cambia de modo).
- Disponibilidad: `NONE`, `ITEM`, `RECIPE`, producto retirado fuera de la lista, DTO sin cantidades para cada rol.
- Permisos: nuevos endpoints de inventario en `403` para CASHIER, WAITER y KITCHEN; `/menu/availability` en `200` para los cuatro perfiles y `401` sin sesión.
- Publicar o retirar un producto no afecta a inventario (regresión de la Fase 3).
- **V8MigrationTest** (patrón de `V7MigrationTest`): V1 a V8 en un esquema aislado con datos reales de V6 y V7: relleno de `stock_mode`, movimientos viejos con `OTHER`, historial inmutable, CHECKs nuevos.

**Concurrencia**
- Dos `PUT` de receta sobre el mismo producto: queda una receta coherente.
- Receta contra vínculo del mismo producto: un solo modo.
- Receta contra desactivación de un ingrediente: `200` o `409 ITEM_INACTIVE`, sin interbloqueo, con recetas cruzadas en distinto orden.
- Entradas con presentaciones concurrentes sobre un artículo: la cadena `quantity_after` queda consistente.
- Conteos físicos simultáneos con el mismo `expectedBefore` (por ejemplo, 10 hilos): **exactamente uno** da `201`, los demás `409 COUNT_STALE`, y el historial gana un solo movimiento.
- Conteo físico contra salidas y entradas simultáneas sobre el mismo artículo: cada conteo da `201` con `quantityAfter = counted` y su `expectedBefore` igual al `quantityAfter` del movimiento anterior, o `409 COUNT_STALE`. Ningún otro código, la cadena no se corta y la existencia no queda negativa.
- Edición de presentación mientras entran movimientos: todo `200` o `201`.

**Mutación** (cada mutante debe hacer fallar al menos una prueba, o documentarse si sobrevive)
- Quitar el bloqueo del producto en `PUT /recipes`.
- Bloquear los artículos en orden descendente.
- Quitar el FK compuesto de `recipe_line`.
- Redondear en lugar de rechazar cantidades no exactas.
- Tomar el factor de la libra desde la receta o la presentación vigente y no desde la instantánea.
- Leer la existencia actual **antes** de bloquear el artículo para compararla con `expectedBefore`.
- No comparar `expectedBefore` con la existencia actual (aceptar siempre el conteo).
- Responder `COUNT_STALE` pero escribir igual el movimiento, o consumir la clave.
- Comparar `expectedBefore` con `counted` en lugar de con la existencia actual.
- Evaluar la regla de diferencia 0 antes que `COUNT_STALE`.
- Calcular `difference` como `counted` sin restar la existencia, o con el signo invertido.
- Reemplazar `Math.multiplyExact` por una multiplicación común, o quitar el tope `floor(1 000 000 / base_quantity)`.
- Devolver `portions > 0` con un ingrediente inactivo.

**Frontend:** Vitest y Playwright para el editor de recetas, el formulario de movimientos con unidad, presentación y motivo, el conteo físico (existencia teórica visible, campo "cantidad contada", diferencia en la vista previa, envío de `expectedBefore`, `COUNT_STALE` con aviso, existencia actualizada y nueva confirmación explícita con otra clave, y resultado del servidor), las alertas y la disponibilidad en la carta, incluido un plato con un ingrediente inactivo (`portions = 0`, "Artículo inactivo").

## 13. Interfaz

- **Artículo:** campo "Mínimo", gestor de presentaciones y contador de alertas en la lista.
- **Movimiento:** selector de unidad (con "1 lb = 500 g" visible), selector de presentación (solo entradas) y motivo del catálogo con detalle libre.
- **Conteo físico:**
  1. Al elegir "Ajuste" el formulario muestra la **existencia teórica actual** del artículo (solo lectura), pide la **cantidad contada** (con unidad) y el detalle obligatorio, y muestra una vista previa de la diferencia como orientación.
  2. Al guardar envía `expectedBefore` (la existencia que mostraba) y `counted`, nunca una diferencia, con una `Idempotency-Key` propia de ese intento.
  3. Si responde `409 COUNT_STALE`, el diálogo **no se cierra** ni reintenta solo: informa "El inventario cambió mientras contabas", reemplaza la existencia teórica por la `currentQuantity` devuelta, conserva lo contado, recalcula la vista previa y exige que el usuario **confirme de nuevo** (el botón vuelve a "Confirmar conteo"). El nuevo intento usa otra `Idempotency-Key`.
  4. Si se registra, muestra lo que devolvió el servidor (`expectedBefore`, `counted`, `difference` y existencia final).
- **Disponibilidad (ADMIN):** `portions` y el ingrediente limitante; con un ingrediente inactivo, "0 porciones, artículo inactivo".
- **Producto del menú:** modo (No controlado, Artículo, Receta) y editor de receta para ADMIN; ADMIN ve las porciones posibles.
- **Carta para meseros, cajeros y cocina:** insignia "Agotado" con su motivo, sin cantidades.

## 14. Fuera de alcance

Descuento automático, reposición, bloqueo de comandas, `SALE`/`SALE_REVERSAL`, cuentas, comandas y pagos (4B y fases posteriores); costos y precios de compra; recetas con subrecetas; pedidos a proveedores; stock mínimo global; borrar `product_id` y `track_stock`.

## 15. Plan de entrega

- Una unidad de comportamiento por commit, cada una de unas 400 líneas o menos cuando sea posible: (1) V8 y dominio con su prueba de migración, (2) unidades, presentaciones y movimientos, (3) mínimo y alertas, (4) modo y recetas, (5) disponibilidad, (6) frontend y (7) documentación.
- Sin push ni PR hasta que lo decidas. La estrategia de entrega es `ask-on-risk`.
- V8 no se aplica a `mongui` sin autorización.

## 16. Estado de la implementación (2026-12-04)

**Estado: implementada y validada técnicamente (2026-12-04); los hallazgos H1 y H2 de la revisión independiente están corregidos y validados de forma focalizada; H3 a H5 quedan como seguimiento técnico. Cierre aprobado por el dueño el 2026-12-04: **Fase 4A cerrada**. La Fase 4B queda fuera de alcance.** Los apartados anteriores siguen siendo el diseño aprobado; este describe lo que existe en la rama `feat/fase-4a-unidades-recetas` (sin commit) y lo que falta comprobar.

### 16.1 Qué se verificó (2026-12-04, contra `mongui_test`)

| Comprobación | Resultado |
|---|---|
| Backend `clean verify` | **265 pruebas, 0 fallos, 0 errores, 0 omitidas** (incluye `InventoryUnitsRecipesIntegrationTest` 25, `InventoryIntegrationTest` 34 y `V8MigrationTest` 1) |
| `ng build` | Correcto |
| Vitest | 22 archivos, 200 pruebas, 0 fallos |
| Playwright (4 proyectos, API simulada) | 254 pasaron, 0 fallaron, 2 omitidas |
| Mutantes de §12 | 10 detectados; M2, M8 y M12b equivalentes; M5 no aplicable (detalle en §16.4) |
| Revisión independiente (solo lectura) | Sin hallazgos CRITICAL ni HIGH; 1 MEDIUM y 4 LOW/NIT (§16.5) |
| Migración V8 | Aplicada solo por las pruebas en `mongui_test`; **no aplicada** a `mongui` |

Las 2 pruebas omitidas de Playwright están en `e2e/responsive.spec.ts` (líneas 85 y 123): `test.skip(isDesktop(page), 'the drawer only exists below 1024 px')`. Se omiten solo en el proyecto de escritorio y ese archivo no se modificó en la 4A.

### 16.2 Decisiones adicionales de la implementación (aceptadas con el cierre)

Estas decisiones **no forman parte de lo aprobado** (D1 a D10, A1 a A6, S15 a S18). Se tomaron al implementar, quedan documentadas aquí y no se cambian ni se revierten sin consulta.

1. **`UNIT_TYPE_LOCKED` ampliado.** Cambiar la unidad base de un artículo (por ejemplo de gramos a unidades) se rechaza con `409 UNIT_TYPE_LOCKED` también cuando el artículo tiene presentaciones o líneas de receta, no solo movimientos. **Ampliación autorizada el 2026-12-04 (H2):** también cuando tiene al menos un producto vinculado, porque `units_per_sale` está expresado en esa unidad. Motivo: una presentación de 50 000 g o una receta de 150 g dejarían de tener sentido.
2. **Validación en dos tiempos.** El formato de las cantidades (dígitos y decimales) se valida antes de bloquear el artículo; la conversión a unidad base, la comparación con `expectedBefore` y los topes se hacen después, bajo el bloqueo. Motivo: la conversión depende del tipo de unidad del artículo, que solo es fiable bajo el bloqueo.
3. **Cantidad ausente en entrada o salida: 400.** Como `quantity` ya no es obligatoria en el cuerpo (el conteo usa `expectedBefore` y `counted`), el servicio responde `400` cuando falta en una entrada o salida, para conservar el comportamiento de la Fase 3.
4. **`ck_movement_type_reason` deberá ensancharse en la 4B.** La restricción de V8 solo admite los pares tipo y motivo de la 4A; `SALE` y `SALE_REVERSAL` exigirán una migración posterior que la reemplace.

### 16.3 Detalles de la implementación que conviene conocer

- `GET /inventory/product-modes` (solo ADMIN) devuelve `[{ productId, stockMode }]` de todos los productos, publicados o no; lo usa el formulario de producto para no deducir el modo.
- `GET /menu/availability` devuelve solo `productId`, `available` y `reason` (`OUT_OF_STOCK` o `ITEM_INACTIVE`), sin cantidades, porciones ni artículos. Su regla de acceso (ADMIN, CASHIER, WAITER, KITCHEN) está en `SecurityConfig`.
- El historial de un conteo calcula `expectedBefore`, `counted` y `difference` a partir de `quantity_after` y `quantity_change`; no se guardan columnas nuevas.
- Una receta con modo controlado pero sin ingredientes (inconsistencia que la base impide con el FK compuesto) se trataría como `OUT_OF_STOCK`.
- En el frontend, `ProductsPanel` pide la disponibilidad por su cuenta (un GET adicional a `/menu/availability` para los perfiles que no son administrador) y cada spec de Playwright lleva su propio mock; `e2e/fixtures.ts` no se modificó.
- El formato de Prettier no se aplicó: 83 de 117 archivos del frontend ya incumplían la configuración antes de esta fase.

### 16.4 Pruebas corregidas y mutantes

**Defectos de las pruebas encontrados al ejecutarlas** (el código de producción no cambió): `InventoryUnitsRecipesIntegrationTest` usaba `kind: "FOOD"` (los tipos válidos son `DISH` y `DIRECT`), esperaba que un artículo con mínimo y existencia 0 no tuviera `lowLevel` (por diseño es `OUT`), usaba nombres de rol en vez de los usuarios de prueba `camila`, `laura` y `jorge`, y comparaba mal un `null` en `portions`.

**Pruebas reforzadas por mutantes que sobrevivían:**
- `UnitConversionTest`: casos 0,5 g, 0,001 lb y 2,5 ml, que sí llegan a la conversión (los anteriores fallaban antes, por formato), para el mutante M4.
- `InventoryUnitsRecipesIntegrationTest.concurrentPutsOnTheSameProductSerialize` (nueva): 16 `PUT /recipes` simultáneos sobre el mismo producto con ingredientes distintos; para el mutante M1.

| Mutante | Resultado |
|---|---|
| M1 quitar el bloqueo del producto en `PUT /recipes` | Detectado (tras agregar la prueba de concurrencia con ingredientes distintos) |
| M2 bloquear los artículos en orden descendente | Equivalente: ninguna otra ruta bloquea varios artículos en orden opuesto, así que no hay interbloqueo posible |
| M3 quitar el FK compuesto de `recipe_line` | Detectado (`V8MigrationTest` y `databaseGuarantees`) |
| M4 redondear en lugar de rechazar cantidades no exactas | Detectado (tras reforzar la prueba) |
| M5 factor de la libra desde la receta o presentación vigente | No aplicable: la cantidad base se guarda en el movimiento y ninguna ruta lee el factor después. Tampoco hay prueba de integración que cambie `pound-grams` |
| M6 leer la existencia antes de bloquear el artículo | Detectado |
| M7 no comparar `expectedBefore` con la existencia actual | Detectado |
| M8 escribir el movimiento antes de responder `COUNT_STALE` | Equivalente: el error revierte la transacción y la clave se libera |
| M9 comparar `expectedBefore` con `counted` | Detectado |
| M10 regla de diferencia 0 antes que `COUNT_STALE` | Detectado |
| M11 `difference` con el signo invertido | Detectado |
| M12a quitar el tope `floor(1 000 000 / base_quantity)` | Detectado |
| M12b `Math.multiplyExact` por multiplicación común | Equivalente: con el tope previo el producto nunca desborda; `multiplyExact` es defensa adicional |
| M13 `portions > 0` con un ingrediente inactivo | Detectado |

Cada mutante se aplicó con respaldo y se restauró; se comprobó byte a byte que el código quedó idéntico.

### 16.5 Revisión independiente (agente de solo lectura)

Sin hallazgos CRITICAL ni HIGH. Revisó V8, movimientos, recetas, unidades, seguridad por roles y el frontend. El dueño autorizó corregir H1 y H2 (ver §16.6); H3 a H5 quedan como seguimiento técnico.

| # | Severidad | Hallazgo | Verificado |
|---|---|---|---|
| H1 | MEDIUM | Un producto en modo RECIPE que no está publicado (retirado o en categoría inactiva) no aparece en `GET /inventory/availability`, y el frontend le asigna "No controlado" (`products-panel.ts` `modeOf`). Al editarlo, elegir Sin control no borra la receta (`#syncMode` solo la borra si el modo inicial es RECIPE) y elegir Artículo da `409 MODE_CONFLICT` después de guardar el producto. Arreglo sugerido: exponer el modo de todos los productos solo al ADMIN, o deshabilitar el selector cuando el modo se desconoce. | Sí, en `products-panel.ts` y `product-form.ts` |
| H2 | LOW | `unitTypeInUse` (X1) no considera los vínculos de producto: un artículo sin movimientos, vinculado con `unitsPerSale = 1`, puede cambiar de UNIT a GRAM y el vínculo cambia de significado. Arreglo sugerido: agregar `products.countByInventoryItemId(id) > 0` (el método ya existe). Amplía X1: requiere decisión. | Sí, en `InventoryService.unitTypeInUse` |
| H3 | LOW | `movement-form.ts`: si `currentQuantity` de `COUNT_STALE` no fuera numérico, el formulario seguiría con el `expectedBefore` viejo. El servidor siempre lo envía como entero: es solo endurecimiento defensivo. | No |
| H4 | LOW | Un `409 KEY_IN_PROGRESS` se trata como fallo definitivo y se regenera la clave; podría duplicar un movimiento si el primero se confirmó. La bandera `submitting` lo hace muy improbable; no confirmado si es alcanzable. | No |
| H5 | NIT | La vista previa del cliente usa aritmética `double` (`inventory.model.ts`); el servidor, con `BigDecimal`, es la autoridad. Sin defecto funcional. | No |

Áreas revisadas sin hallazgos: V8 (aditiva, V6 y V7 intactas, historial inmutable sin tocar, relleno compatible), transacciones, orden de bloqueos, idempotencia y `COUNT_STALE` bajo bloqueo, desbordes, aritmética exacta y topes, rutas de `MODE_CONFLICT`, orden de las reglas de `SecurityConfig` y respuesta sin cantidades de `/menu/availability`, y los flujos de conteo físico, alertas y recetas del frontend.

### 16.6 Corrección de H1 y H2 (validación focalizada, 2026-12-04)

Autorizada por el dueño con alcance limitado; no se repitió `clean verify`, la batería completa de Vitest ni Playwright.

**H1 (MEDIUM, corregido).** El administrador conoce ahora el modo real de **todos** los productos, publicados o no:
- Backend: `GET /api/v1/inventory/product-modes` (solo ADMIN, bajo `/inventory/**`) devuelve `[{ productId, stockMode }]` de todos los productos. No se tocó `/inventory/availability` (sigue siendo la disponibilidad de los publicados, R13) ni ningún endpoint accesible a otros perfiles; los DTO de producto siguen sin exponer el modo.
- Frontend: el panel de productos lee esa lista (solo para ADMIN) y el formulario de edición ya **no deduce** `NONE` ni `ITEM` del vínculo. Si el modo real no se conoce, el selector queda deshabilitado con el mensaje "No se pudo determinar el modo de control de este producto, así que no se puede cambiar ahora. Recarga la página e inténtalo de nuevo.", la lista muestra "Modo desconocido" y guardar el producto no toca la receta ni el vínculo.
- Las reglas existentes no cambian: con modo conocido, pasar de RECIPE a ITEM sigue exigiendo quitar la receta antes, y elegir Sin control sigue siendo la acción explícita que quita la receta o el vínculo.

**H2 (LOW, corregido; ampliación autorizada de X1).** `UNIT_TYPE_LOCKED` también bloquea el cambio de unidad base cuando el artículo tiene **al menos un producto vinculado** (`products.countByInventoryItemId`), porque `units_per_sale` está expresado en esa unidad base. X2, X3 y X4 no cambian.

**Pruebas y resultado:**

| Comprobación | Resultado |
|---|---|
| `InventoryUnitsRecipesIntegrationTest` (27: 2 nuevas, `unitTypeLockedByLinkedProduct` y `productModesCoverUnpublishedProducts`), `InventoryIntegrationTest` (34) y `UsersApiSecuritySliceTest` (19), contra `mongui_test` | 80 pruebas, 0 fallos |
| Vitest de `features/menu` y `features/inventory` (2 archivos; 2 pruebas nuevas, "H1 …") | 87 pruebas, 0 fallos |
| `ng build` | Correcto |
| Playwright `e2e/menu.spec.ts` (4 proyectos) | 72 pasaron, 0 fallaron |
| Mutante: quitar `countByInventoryItemId` de `unitTypeInUse` | Detectado por `unitTypeLockedByLinkedProduct` |
| Mutante: `modeUnknown` siempre falso | Detectado por la prueba "H1 when the real mode is unknown …" |

Los mutantes se aplicaron con respaldo y el código se restauró idéntico. Para que el mock compartido de Playwright conozca el endpoint nuevo se agregó una ruta a `e2e/fixtures.ts` (el modo sale de los vínculos del propio mock); sin ella, los 2 casos de `menu.spec.ts` que usan el mock compartido veían el modo como desconocido. **No se ejecutó** el resto de los specs de Playwright (`inventory`, `responsive`, `tables`): `inventory.spec.ts` lleva su propio mock y los otros dos no editan modos de producto.

**Seguimiento técnico (sin corregir, por decisión del dueño):**
- H3 (LOW): `movement-form.ts` no actualiza `expectedBefore` si `currentQuantity` de `COUNT_STALE` no fuera numérico. El servidor siempre lo envía como entero: es solo endurecimiento defensivo.
- H4 (LOW): un `409 KEY_IN_PROGRESS` se trata como fallo definitivo y se regenera la clave; podría duplicar un movimiento solo si el primero ya se confirmó. La bandera `submitting` lo hace muy improbable y no se confirmó que sea alcanzable.
- H5 (NIT): la vista previa del cliente usa aritmética `double`; la autoridad es el servidor con `BigDecimal`, y el tope rechaza los valores donde diferiría.

### 16.7 Cierre

El dueño aprobó el cierre de la Fase 4A el 2026-12-04, con las decisiones X1 a X4 aceptadas. H3, H4 y H5 siguen como seguimiento técnico. V7 y V8 siguen sin aplicarse a la base de desarrollo `mongui`; la Fase 4B (descuento automático por ventas) no está iniciada.
