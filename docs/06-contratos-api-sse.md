# 06 — Contratos de API REST y eventos SSE

> Contratos PROPUESTOS. No hay endpoints implementados. Ejemplos ilustrativos. Formato: JSON, UTF-8, dinero en pesos enteros (COP), fechas ISO-8601 UTC.

## 1. Convenciones

- Base: `/api/v1`. Autenticación: cookie de sesión `HttpOnly; Secure; SameSite=Lax` (permite `EventSource`, que **no** admite cabeceras personalizadas) o token Bearer para clientes REST (DP-17).
- Idempotencia: cabecera `Idempotency-Key: <uuid>` **obligatoria** en `POST` de comandas y pagos. Misma clave + mismo cuerpo ⇒ misma respuesta con `Idempotent-Replayed: true`. Misma clave + cuerpo distinto ⇒ `422 IDEMPOTENCY_KEY_REUSED`. **Ventana: 24 horas**; pasado ese plazo la clave se purga y se trata como nueva (ver `docs/17`).
- Concurrencia optimista: `version` en cuenta; `expected_version` en el cobro.
- Errores:

```json
{ "error": { "code": "TABLE_OCCUPIED", "message": "La mesa 4 la atiende Laura", "details": { "waiter": "Laura" } } }
```

| HTTP | Códigos de error usados |
|---|---|
| 400 | `VALIDATION_ERROR`, `NOTE_TOO_LONG` |
| 401/403 | `UNAUTHENTICATED`, `FORBIDDEN_ROLE`, `NOT_RESPONSIBLE`, `TRANSITION_NOT_ALLOWED`, `CASH_CLOSED` |
| 404 | `NOT_FOUND`, `QR_INVALID` |
| 409 | `COUNT_STALE`, `MODE_CONFLICT`, `UNIT_TYPE_LOCKED`, `ITEM_INACTIVE`, `PRESENTATION_INACTIVE`, `DUPLICATE_PRESENTATION`, `TABLE_OCCUPIED`, `ACCOUNT_NOT_OPEN`, `STALE_STATE`, `STALE_ACCOUNT`, `OUT_OF_STOCK`, `REQUIRES_APPROVAL`, `UNDELIVERED_ITEMS`, `PAYMENT_MISMATCH`, `TABLE_NUMBER_TAKEN` |
| 422 | `IDEMPOTENCY_KEY_REUSED`, `QUANTITY_OUT_OF_RANGE`, `QUANTITY_NOT_EXACT`, `UNIT_INCOMPATIBLE`, `FIELD_NOT_ALLOWED` |

## 2. Mesas y QR (ADMIN; lectura WAITER/CASHIER)

| Método y ruta | Rol | Descripción |
|---|---|---|
| `GET /tables` | ADMIN, WAITER, CASHIER | Lista con estado derivado y, en mesas ocupadas, el responsable (`account.waiter.id` y `name`; ningún otro dato del mesero) |
| `POST /tables` | ADMIN | Crea mesa (genera QR activo) |
| `PATCH /tables/{id}` | ADMIN | Edita capacidad / activa / desactiva |
| `GET /tables/{id}/qr` | ADMIN | Token y URL del QR activo |
| `POST /tables/{id}/qr/regenerate` | ADMIN | Desactiva el anterior y crea otro |
| `GET /tables/by-qr/{token}` | WAITER | Resuelve mesa por QR (`404 QR_INVALID` si inactivo) |

`POST /tables` — solicitud `{ "number": 6, "capacity": 4 }` → `201`
```json
{ "id": "tbl_6", "number": 6, "capacity": 4, "status": "FREE", "qr": { "token": "qr_9f2c…", "url": "https://app.ejemplo/m/qr_9f2c…" } }
```
`409 TABLE_NUMBER_TAKEN` si el número está en uso.

`GET /tables` → `200`
```json
[{ "id": "tbl_4", "number": 4, "capacity": 4, "status": "OCCUPIED", "account": { "id": "acc_1041", "waiter": { "id": "u2", "name": "Carlos" } } }]
```

## 3. Cuentas

> Las secciones 3, 4 y 7 son el contrato de la Fase 5 (cuentas, comandas, cocina y alerta al mesero), formalizada en `odd/tasks/fase-5-cuentas-comandas-cocina.md`. La fase no incluye cobro ni historial de cocina (`GET /kitchen/history`), ni los eventos `account.payment-requested`, `account.closed` y `table.changed` (E3-4, fuera de la Fase 5).

| Método y ruta | Rol | Descripción |
|---|---|---|
| `POST /accounts` | WAITER | Abre cuenta `{ "table_id": "tbl_4" }`; el mesero queda responsable |
| `GET /accounts?status=OPEN,PAYMENT_REQUESTED` | WAITER (propias), CASHIER, ADMIN | Lista |
| `GET /accounts/{id}` | idem | Detalle con comandas, platos, total y `version` |
| `POST /accounts/{id}/request-close` | WAITER responsable | `OPEN → PAYMENT_REQUESTED` |
| `POST /accounts/{id}/reopen` | WAITER responsable | `PAYMENT_REQUESTED → OPEN` |

`POST /accounts` → `201` / `409 TABLE_OCCUPIED`
```json
{ "id": "acc_1041", "ticket_number": 1041, "table_id": "tbl_4", "status": "OPEN", "waiter_id": "u2", "version": 1, "total": 0 }
```

`GET /accounts/acc_1041` → `200`
```json
{
  "id": "acc_1041", "ticket_number": 1041, "table": { "id": "tbl_4", "number": 4 },
  "status": "OPEN", "version": 3, "total": 45000,
  "commands": [{
    "id": "cmd_1", "sequence": 1, "sent_at": "2026-12-02T18:02:11Z",
    "items": [
      { "id": "itm_1", "product": "Hamburguesa especial", "quantity": 1, "unit_price": 28000, "note": "sin cebolla", "status": "IN_PREPARATION" },
      { "id": "itm_2", "product": "Papas fritas", "quantity": 1, "unit_price": 12000, "note": null, "status": "READY" },
      { "id": "itm_3", "product": "Gaseosa", "quantity": 1, "unit_price": 5000, "note": null, "status": "DELIVERED" }
    ]
  }]
}
```

## 4. Comandas y platos

| Método y ruta | Rol | Descripción |
|---|---|---|
| `POST /accounts/{id}/commands` | WAITER responsable | Envía comanda. **`Idempotency-Key` obligatoria** |
| `PATCH /items/{id}/status` | KITCHEN / WAITER | Transición de estado |
| `POST /items/{id}/cancel` | Solo con la cuenta `OPEN` (con la cuenta en `PAYMENT_REQUESTED` o `CLOSED` no cancela ningún rol: `409 ACCOUNT_NOT_OPEN`); un plato `DELIVERED` o `CANCELLED` no se cancela por ningún rol: `403 TRANSITION_NOT_ALLOWED`. WAITER responsable (solo `PENDING`; en otro estado `409 REQUIRES_APPROVAL`); ADMIN (`PENDING`, `IN_PREPARATION` o `READY`, directo, sin motivo obligatorio ni flujo de aprobación; DP-04) | Cancela plato |
| `GET /kitchen/board` | KITCHEN, ADMIN | Platos activos de cocina, **sin precios** |
| `GET /kitchen/history?shift=current` | KITCHEN, ADMIN | Historial del turno |

`POST /accounts/acc_1041/commands` — cabecera `Idempotency-Key: 6b1f…`
```json
{ "items": [
  { "product_id": "p_burger", "quantity": 1, "note": "sin cebolla" },
  { "product_id": "p_fries",  "quantity": 1 },
  { "product_id": "p_soda",   "quantity": 1 }
] }
```
→ `201`
```json
{ "id": "cmd_1", "sequence": 1, "account_version": 2,
  "items": [ { "id": "itm_1", "status": "PENDING" }, { "id": "itm_2", "status": "PENDING" }, { "id": "itm_3", "status": "READY" } ] }
```
Errores: `409 ACCOUNT_NOT_OPEN` (cuenta en `PAYMENT_REQUESTED`/`CLOSED`), `409 OUT_OF_STOCK` (toda la comanda se rechaza, sin efectos parciales; **solo desde la Fase 4B**, la Fase 5 no valida ni descuenta stock), `403 NOT_RESPONSIBLE`, `400 NOTE_TOO_LONG`.
Reintento con la misma clave → `200` + `Idempotent-Replayed: true` y el mismo cuerpo.

`PATCH /items/itm_2/status` — solicitud **condicional**:
```json
{ "from": "IN_PREPARATION", "to": "READY" }
```
→ `200`
```json
{ "id": "itm_2", "status": "READY", "notification": { "id": "ntf_77", "status": "CREATED", "event_seq": 214, "recipient": "Carlos" } }
```
- `from` no coincide con el estado actual → `409 STALE_STATE` (**no** crea notificación).
- Transición no permitida para el rol → `403 TRANSITION_NOT_ALLOWED`. El mismo código se usa al intentar cancelar (`POST /items/{id}/cancel`) un plato `DELIVERED` o `CANCELLED`: ningún rol tiene esa transición.
- `DELIVERED` por quien no es responsable → `403 NOT_RESPONSIBLE`.

Tabla de transiciones válidas:

| De → A | Rol |
|---|---|
| `PENDING → IN_PREPARATION` | KITCHEN |
| `IN_PREPARATION → READY` | KITCHEN |
| `READY → DELIVERED` | WAITER responsable |

## 5. Pagos y caja

| Método y ruta | Rol | Descripción |
|---|---|---|
| `POST /accounts/{id}/payment` | CASHIER | Registra pago y cierra cuenta. **`Idempotency-Key` obligatoria** |
| `GET /payment-methods` | todos | Medios activos |
| `POST /payment-methods`, `PATCH /payment-methods/{code}` | ADMIN | Configuración |
| `POST /cash-sessions` | CASHIER | Abre caja `{ "opening_amount": 100000 }` |
| `GET /cash-sessions/current` | CASHIER, ADMIN | Caja abierta con esperado en efectivo |
| `POST /cash-sessions/current/movements` | CASHIER | `{ "type":"OUT","amount":20000,"concept":"Compra de hielo" }` |
| `POST /cash-sessions/current/count` | CASHIER | Arqueo `{ "counted_cash": 183000 }` |
| `GET /cash-sessions?from=&to=` | CASHIER, ADMIN | Historial |

`POST /accounts/acc_1041/payment` — `Idempotency-Key` obligatoria
```json
{ "expected_version": 4, "confirm_undelivered": false,
  "lines": [ { "method": "CASH", "amount": 20000 }, { "method": "NEQUI", "amount": 25000 } ] }
```
→ `201`
```json
{ "payment_id": "pay_55", "account": { "id": "acc_1041", "status": "CLOSED" }, "table": { "id": "tbl_4", "status": "FREE" },
  "total": 45000, "receipt": { "number": "R-1041", "lines": [ { "method": "CASH", "amount": 20000 }, { "method": "NEQUI", "amount": 25000 } ] } }
```
Errores: `409 STALE_ACCOUNT` (la `version` cambió: hay que recargar), `409 ACCOUNT_NOT_OPEN` (ya cerrada), `409 PAYMENT_MISMATCH` (Σ ≠ total), `409 UNDELIVERED_ITEMS` (si `confirm_undelivered=false` y hay platos sin entregar; RP-06), `403 CASH_CLOSED`.

`POST …/count` → `200`
```json
{ "expected_cash": 185000, "counted_cash": 183000, "difference": -2000 }
```

## 6. Inventario (ADMIN)

> El contrato implementado en la Fase 3 (inventario maestro de artículos) está en `docs/19` y el de la Fase 4A (unidades, presentaciones, recetas, alertas y disponibilidad) en `docs/20`; este último manda sobre esta tabla.

| Método y ruta | Descripción |
|---|---|
| `GET /inventory/items?type=&active=` | Artículos del catálogo maestro con existencia y cantidad de productos vinculados |
| `POST /inventory/items` | `{ "name":"Harina","itemType":"INGREDIENT","unitType":"GRAM" }` (`unit` solo con `UNIT`) |
| `PATCH /inventory/items/{id}` | Edita nombre, tipo y etiqueta; la unidad base solo cambia sin movimientos |
| `PATCH /inventory/items/{id}/active` | `{ "active": false }` |
| `POST /inventory/items/{id}/movements` | `{ "type":"ENTRY","quantity":24,"unit":"KG","reasonCode":"PURCHASE","reason":"Compra proveedor" }`. `reasonCode` obligatorio (`ENTRY`→`PURCHASE`/`OTHER`, `EXIT`→`WASTE`/`OTHER`); `unit` (`G`,`KG`,`LB`,`ML`,`L`,`UNIT`) o `presentationId` convierten a la unidad base. Conteo físico: `{ "type":"ADJUSTMENT","expectedBefore":10,"counted":8,"reasonCode":"OTHER","reason":"Conteo" }`; si la existencia cambió responde `409 COUNT_STALE` con `currentQuantity`. La respuesta incluye `expectedBefore`, `counted` y `difference` |
| `GET /inventory/movements?itemId=&from=&to=&page=&size=` | Historial paginado con `reasonCode` y la cantidad ingresada (más adelante incluirá `SALE` y `SALE_REVERSAL` generados por comandas) |
| `GET /inventory/units` | Unidades de entrada admitidas y su factor a la unidad base |
| `GET/POST /inventory/items/{id}/presentations`, `PATCH/DELETE …/{presentationId}` | Presentaciones de compra de un artículo |
| `GET /inventory/alerts` | Artículos con stock mínimo en nivel `LOW` u `OUT` |
| `GET/PUT/DELETE /inventory/recipes/{productId}` | Receta de un producto (`RECIPE`): 1 a 30 líneas `{ inventoryItemId, quantity, unit }` |
| `GET /inventory/availability` | Disponibilidad (`portions`, `limitingItem`) de los productos publicados |
| `GET /inventory/product-modes` | `[{ productId, stockMode }]` de todos los productos, publicados o no (ADMIN) |
| `GET /menu/availability` | ADMIN, CASHIER, WAITER y KITCHEN; solo `productId`, `available`, `reason` (`OUT_OF_STOCK`, `ITEM_INACTIVE`) |
| `GET /inventory/product-links` | Productos del menú vinculados a un artículo |
| `PUT /inventory/product-links/{productId}` | `{ "inventoryItemId":3,"unitsPerSale":1 }`; `409 MODE_CONFLICT` si el producto tiene receta |
| `DELETE /inventory/product-links/{productId}` | Deja el producto como no controlado |

Los movimientos `SALE`/`SALE_REVERSAL` **no** tienen endpoint público: los crea el servidor dentro de la transacción de la comanda/cancelación (no existen todavía).

## 7. Notificaciones y SSE

| Método y ruta | Rol | Descripción |
|---|---|---|
| `GET /stream` | autenticado | Canal `text/event-stream` según el rol del usuario |
| `GET /notifications?status=CREATED,RECEIVED` | WAITER | Pendientes del mesero (recuperación) |
| `POST /notifications/{id}/received` | WAITER | El cliente confirma recepción (`CREATED→RECEIVED`) |
| `GET /waiter/ready-items` | WAITER | Platos `READY` no entregados de sus cuentas (fuente de la pestaña "Listos") |

### 7.1 Formato del canal

```
GET /api/v1/stream
Accept: text/event-stream
Last-Event-ID: 213        ← lo envía el navegador al reconectar
```
```
retry: 3000

id: 214
event: item.ready
data: {"notification_id":"ntf_77","item_id":"itm_2","table":4,"product":"Hamburguesa especial","quantity":1,"note":"sin cebolla","command_id":"cmd_1","account_id":"acc_1041","ready_at":"2026-12-02T18:09:40Z"}

: heartbeat
```
- `id` = `event_seq` monótono por destinatario. Al reconectar el servidor reenvía todo lo que tenga `seq > Last-Event-ID` y aún no `ATTENDED`.
- Heartbeat (comentario `:`) cada 20 s para detectar conexiones muertas y evitar cortes de proxies.
- Cliente: deduplica por `notification_id`; reconexión con *backoff* exponencial (3 s → 30 s) con *jitter*.

### 7.2 Catálogo de eventos

| Evento | Destinatario | Payload mínimo |
|---|---|---|
| `item.ready` | Mesero responsable | `notification_id, item_id, table, product, quantity, note` |
| `command.complete` | Mesero responsable | `notification_id, command_id, table, sequence` (solo comandas con ≥2 platos) |
| `kds.command.created` | KITCHEN | `command_id, table, items[{id, product, quantity, note}]` (sin precios) |
| `kds.item.cancelled` | KITCHEN y el mesero responsable del plato (`account.waiter_id`) | `item_id, table` (un plato `READY` cancelado descarta su notificación pendiente; ver §7.3) |
| `kds.item.updated` | KITCHEN, ADMIN | `item_id, status` (sincroniza tableros) |
| `account.payment-requested` | CASHIER, ADMIN | `account_id, table, total` |
| `account.closed` | WAITER responsable | `account_id, table` |
| `table.changed` | todos los roles de sala | `table_id, status` |

### 7.3 Reglas del canal

1. **Fuente de verdad = base de datos.** El canal es solo transporte: si se pierde, `GET /notifications` y `GET /waiter/ready-items` reconstruyen el estado.
2. **Sin duplicados.** `UNIQUE(kind, command_item_id)` en `notification` + transición condicional (`409 STALE_STATE`).
3. **Destinatario** = `account.waiter_id` al momento de pasar a `READY`. Si no hay conexión: la notificación queda `CREATED` (DP-12, aprobada para la Fase 5: sin escalamiento automático; la alerta se recupera al reconectar).
4. **Estados:** `CREATED → RECEIVED → ATTENDED`.
5. **Plato `READY` cancelado:** la notificación pendiente (`CREATED` o `RECEIVED`) se descarta y deja de mostrarse (no pasa a `ATTENDED`, no se agregan estados): no aparece en `GET /notifications` ni en `GET /waiter/ready-items`, y no se reenvía por `Last-Event-ID`. La cancelación se comunica con el evento existente `kds.item.cancelled`, sin crear otro. **Destinatario:** además de cocina, el mesero responsable, que es `account.waiter_id` de la cuenta a la que pertenece el plato (el mismo destinatario que recibió `item.ready`; la cuenta no cambia de responsable en la Fase 5). **Retiro sin recargar:** el cliente del mesero identifica la alerta por `item_id` (presente en `item.ready` y en `kds.item.cancelled`), quita el plato de "Listos" y retira su banner si estaba visible; si el `item_id` no corresponde a ninguna alerta ni plato que tenga, ignora el evento. Si el mesero no estaba conectado, no hace falta reenviar nada: al reconectar, `GET /waiter/ready-items` y `GET /notifications` ya excluyen el plato cancelado.
6. **Límite de conexiones:** una pestaña activa por usuario es lo recomendado; varias reciben el mismo evento y deduplican.

### 7.4 Limitaciones que el diseño reconoce

- `navigator.vibrate` no existe en iOS Safari ni funciona con la pantalla bloqueada; el sonido requiere un gesto previo del usuario.
- SSE solo funciona mientras la página está viva. Con el navegador en segundo plano o cerrado, los sistemas operativos suspenden la conexión.
- **Alerta in-app ≠ notificación push.** Web Push (Service Worker + permiso del usuario) es una fase aparte, dependiente de plataforma (DP-14).
- HTTP/1.1 limita ~6 conexiones por dominio por navegador; con HTTP/2 no es problema.

## 8. Trazabilidad con las reglas

| Regla | Mecanismo en este contrato |
|---|---|
| RN-05 sin notificaciones duplicadas | `from` condicional + `UNIQUE(kind, command_item_id)` |
| RN-16 / H2 | `Idempotency-Key` |
| RN-17 / H1 | `expected_version`, bloqueo de cuenta, `409 ACCOUNT_NOT_OPEN` |
| RP-01 responsable | `403 NOT_RESPONSIBLE` |
| RP-06 | `confirm_undelivered` |
| RP-08 | `OUT_OF_STOCK` + movimientos `SALE` (Fase 4B; la Fase 5 solo publica el evento interno de envío) |
