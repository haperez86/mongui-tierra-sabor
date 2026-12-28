# 06 — Contratos de API REST y eventos SSE

> Formato: JSON, UTF-8, dinero en pesos enteros (COP), fechas ISO-8601 UTC. **Convención vigente (aprobada para la Fase 5, opción A):** nombres en `camelCase`, identificadores numéricos y errores como `ProblemDetail` con la propiedad `code`, igual que las fases 1 a 4A (ver `docs/18`, `docs/19` y `docs/20`). Los endpoints de cuentas de §3 están implementados (T2, con sus pruebas de integración aún por ejecutar); los de comandas, cocina y notificaciones (§4 y §7) son contrato de la Fase 5 todavía sin implementar, con ejemplos ya en la convención vigente. Los ejemplos de pagos y caja (§5) siguen en el formato propuesto original (`snake_case`, ids con prefijo) y se reescriben a la convención vigente cuando se implementen.

## 1. Convenciones

- Base: `/api/v1`. Autenticación: cookie de sesión `HttpOnly; Secure; SameSite=Lax` (permite `EventSource`, que **no** admite cabeceras personalizadas) o token Bearer para clientes REST (DP-17).
- Idempotencia: cabecera `Idempotency-Key: <uuid>` **obligatoria** en `POST` de comandas y pagos. Misma clave + mismo cuerpo ⇒ misma respuesta con `Idempotency-Replayed: true` (nombre de la cabecera tal como lo implementa `IdempotencyService`; el texto anterior decía `Idempotent-Replayed`). Misma clave + cuerpo distinto ⇒ `422 IDEMPOTENCY_KEY_REUSED`. **Ventana: 24 horas**; pasado ese plazo la clave se purga y se trata como nueva (ver `docs/17`).
- Concurrencia optimista: `version` en cuenta; `expected_version` en el cobro.
- Errores: `ProblemDetail` (RFC 9457) con `title`, `status`, `detail` (mensaje en español para el usuario) y la propiedad `code` cuando el error tiene un código estable. Las propiedades adicionales van al mismo nivel que `code`:

```json
{ "title": "Conflicto", "status": 409, "detail": "La mesa 4 la atiende Laura Gómez", "code": "TABLE_OCCUPIED", "waiter": "Laura Gómez" }
```

Un error sin código (por ejemplo, un `404` de recurso inexistente o un `400` de validación) trae solo `title`, `status` y `detail`.

| HTTP | Códigos de error usados |
|---|---|
| 400 | `VALIDATION_ERROR`, `NOTE_TOO_LONG` |
| 401/403 | `UNAUTHENTICATED`, `FORBIDDEN_ROLE`, `NOT_RESPONSIBLE`, `TRANSITION_NOT_ALLOWED`, `CASH_CLOSED` |
| 404 | `NOT_FOUND`, `QR_INVALID` (un `404` de mesa o de cuenta inexistente sale sin `code`, como los demás `404` implementados) |
| 409 | `CASH_CLOSE_REQUIRED`, `COUNT_STALE`, `MODE_CONFLICT`, `UNIT_TYPE_LOCKED`, `ITEM_INACTIVE`, `PRESENTATION_INACTIVE`, `DUPLICATE_PRESENTATION`, `TABLE_OCCUPIED`, `TABLE_INACTIVE`, `ACCOUNT_NOT_OPEN`, `STALE_STATE`, `STALE_ACCOUNT`, `OUT_OF_STOCK`, `REQUIRES_APPROVAL`, `UNDELIVERED_ITEMS`, `PAYMENT_MISMATCH`, `TABLE_NUMBER_TAKEN` |
| 422 | `IDEMPOTENCY_KEY_REUSED`, `QUANTITY_OUT_OF_RANGE`, `QUANTITY_NOT_EXACT`, `UNIT_INCOMPATIBLE`, `FIELD_NOT_ALLOWED` |

## 2. Mesas y QR (ADMIN; lectura WAITER/CASHIER)

| Método y ruta | Rol | Descripción |
|---|---|---|
| `GET /tables` | ADMIN, WAITER, CASHIER | Lista con estado derivado (`FREE`, `OCCUPIED` o `INACTIVE`) y, en mesas ocupadas, el responsable (`account.waiter.id` y `name`). Solo ADMIN y CASHIER reciben además `account.id`, `account.version` (el `expectedVersion` de liberar), `account.ticketNumber` y `account.hasOrders`; el mesero no |
| `POST /tables` | ADMIN | Crea mesa (genera QR activo) |
| `PATCH /tables/{id}` | ADMIN | Edita capacidad / activa / desactiva |
| `GET /tables/{id}/qr` | ADMIN | Token y URL del QR activo |
| `POST /tables/{id}/qr/regenerate` | ADMIN | Desactiva el anterior y crea otro |
| `POST /tables/{id}/release` | ADMIN, CASHIER (`force=true`: solo ADMIN) | Libera una mesa ocupada. Cuerpo `{ expectedVersion, force, reason }`. La cuenta pasa a `CANCELLED` y la mesa queda libre; queda una fila en `table_release_audit`. Sin pedidos (ningún plato no cancelado): libera. Con pedidos y sin `force`: `409 TABLE_HAS_ORDERS`. Con `force=true`: exige `reason` (`400 REASON_REQUIRED`), cancela los platos no entregados (repone stock, avisa a cocina) y registra los entregados como no cobrados; nunca borra pedidos, pagos ni movimientos. `403 FORCE_ADMIN_ONLY` si un cajero envía `force=true`; el mesero siempre recibe `403`. `409 STALE_ACCOUNT` si `expectedVersion` ya no es la de la cuenta; `409 TABLE_NOT_OCCUPIED` si la mesa está libre |
| `GET /corrections/open-accounts` | ADMIN | Cuentas `OPEN`/`PAYMENT_REQUESTED` con sus platos activos: `{ accountId, ticketNumber, tableId, tableNumber, waiterName, status, version, total, items[{ itemId, commandSequence, productName, quantity, unitPrice, subtotal, status, restockDefault, stockDeducted }] }`. `restockDefault` es verdadero si el plato no estaba listo y tuvo descuento de stock |
| `GET /corrections/paid-accounts?limit=30` | ADMIN | Cuentas cobradas (pago activo): `{ accountId, ticketNumber, tableNumber, total, paidAt, methods, cashSessionId, cashSessionStatus, version, voidable, blockedReason }`. `voidable=false` si su caja ya cerró |
| `GET /corrections/cash-sessions?limit=30` | ADMIN | Turnos de caja: `{ id, status, openedAt, openingAmount, activePayments, cashIn, cashOut, version, voidable, blockedReason }` |
| `GET /corrections/audit?page&size&kind&from&to&actorId` | ADMIN | Auditoría de correcciones (`TABLE_RELEASE`, `ITEM_REMOVED`, `ACCOUNT_VOIDED`, `CASH_SESSION_VOIDED`, `DATA_RESET`), la más reciente primero, con filtros y paginación en el servidor (`size` 1–100, `page` desde 0). `from` y `to` son fechas `YYYY-MM-DD` del día de negocio (America/Bogota), ambas inclusivas; `actorId` es el id del usuario; `kind` el tipo. Todos opcionales; `from` posterior a `to` responde `400`. Respuesta: `{ content[{ id, kind, actorName, at, entityType, entityId, reason, before, after }], page, size, totalElements }`. El `id` de una liberación de mesa va en negativo para no chocar con el de una corrección |
| `POST /corrections/items/{itemId}/remove` | ADMIN | En todas las correcciones (`/corrections/**` con `reason`) el motivo se recorta y debe tener de 10 a 200 caracteres: si no, `400 REASON_REQUIRED` con el mensaje que dice el mínimo o el máximo. Quita un plato (cualquier estado, incluido entregado) de una cuenta `OPEN` o `PAYMENT_REQUESTED`. Cuerpo `{ expectedVersion, restock, reason }`. El plato queda `CANCELLED`; repone stock (`SALE_REVERSAL`) solo con `restock=true` y movimientos `SALE` sin reversa. `409 STALE_ACCOUNT`, `409 ACCOUNT_NOT_REMOVABLE` (cuenta cobrada: usar anular cobro), `409 ITEM_ALREADY_CANCELLED`, `400 REASON_REQUIRED`. Responde `{ itemId, accountId, accountVersion, accountTotal, restocked }` |
| `POST /corrections/accounts/{accountId}/void` | ADMIN | Anula una cuenta cobrada: cuenta y pago pasan a `VOIDED` (no se borra nada); el pago sale de ventas, informes y efectivo esperado de su caja. Cuerpo `{ expectedVersion, restock, reason }`. `409 CASH_SESSION_CLOSED` si su caja ya cerró, `409 ACCOUNT_NOT_PAID`, `409 ACCOUNT_ALREADY_VOIDED`, `409 STALE_ACCOUNT`. Con `restock=true` escribe `SALE_REVERSAL` donde faltaba la reversa |
| `POST /corrections/cash-sessions/{id}/void` | ADMIN | Anula una caja sin pagos activos y sus movimientos; queda sin caja abierta para abrir una nueva. Cuerpo `{ expectedVersion, reason }`. `409 CASH_SESSION_HAS_PAYMENTS`, `409 CASH_ALREADY_VOIDED`, `409 STALE_CASH_SESSION`. `version` de la caja sube con cada cobro, movimiento, arqueo y cierre |
| `POST /corrections/reset` | ADMIN | Reinicia los datos operativos (lo único que borra). Cuerpo `{ confirmation: "REINICIAR", reason }`. `400 CONFIRMATION_MISMATCH`, `409 OPEN_ACCOUNTS_EXIST`, `500 BACKUP_FAILED` (sin respaldo no se borra nada), `409 INVENTORY_MISMATCH` (la existencia no cuadra con los movimientos: se revierte todo). Responde `{ backupFile, deleted{...} }`. Ver `docs/28-correcciones-admin.md` |
| `GET /tables/by-qr/{token}` | WAITER | Resuelve mesa por QR (`404 QR_INVALID` si inactivo) |

`POST /tables` — solicitud `{ "number": 6, "capacity": 4 }` → `201`
```json
{ "id": 6, "number": 6, "capacity": 4, "active": true, "status": "FREE" }
```
`409 TABLE_NUMBER_TAKEN` si el número está en uso. Las rutas, el acceso por QR y PIN y el pase de mesa que están implementados son los de `docs/18`, que manda sobre esta tabla; el QR y el PIN no viajan en la respuesta de `POST /tables` ni en `GET /tables`.

`GET /tables` → `200`
```json
[{ "id": 4, "number": 4, "capacity": 4, "active": true, "status": "OCCUPIED", "account": { "waiter": { "id": 2, "name": "Carlos Pérez" } } },
 { "id": 5, "number": 5, "capacity": 2, "active": true, "status": "FREE" }]
```

## 3. Cuentas

> Las secciones 3, 4 y 7 son el contrato de la Fase 5 (cuentas, comandas, cocina y alerta al mesero), formalizada en `odd/tasks/fase-5-cuentas-comandas-cocina.md`. La fase no incluye cobro (E7 mínimo, en §5) ni historial de cocina (`GET /kitchen/history`), ni los eventos `account.payment-requested`, `account.closed` y `table.changed` (E3-4, fuera de la Fase 5).

| Método y ruta | Rol | Descripción |
|---|---|---|
| `POST /accounts` | WAITER | Abre cuenta `{ "tableId": 4 }`; el mesero queda responsable. No exige el pase de mesa |
| `GET /accounts?status=OPEN,PAYMENT_REQUESTED` | WAITER (propias), CASHIER, ADMIN | Lista |
| `GET /accounts/{id}` | idem | Detalle con comandas, platos, total y `version` |
| `POST /accounts/{id}/request-close` | WAITER responsable | `OPEN → PAYMENT_REQUESTED` (implementado, T3) |
| `POST /accounts/{id}/reopen` | WAITER responsable | `PAYMENT_REQUESTED → OPEN` (implementado, T3) |

`POST /accounts` → `201` (implementado, T2)
```json
{ "id": 1041, "ticketNumber": 1041, "tableId": 4, "tableNumber": 4, "status": "OPEN", "waiterId": 2,
  "waiterName": "Carlos Pérez", "openedAt": "2026-12-02T18:00:03Z", "version": 1, "total": 0 }
```
La misma forma devuelve cada elemento de `GET /accounts`. Campos: `ticketNumber` (de una secuencia continua), `tableNumber` y `waiterName` (para mostrar sin consultas adicionales), `openedAt`, `version` (la de lo cobrable: sube al agregar una comanda, cancelar un plato, solicitar el cierre o reabrir; no con las transiciones de preparación o entrega) y `total` (suma de los platos no cancelados).

`GET /accounts?status=OPEN,PAYMENT_REQUESTED` → `200`: lista ordenada de la más reciente a la más antigua. Sin `status`, las cuentas `OPEN` y `PAYMENT_REQUESTED`; un estado inválido da `400`. El mesero recibe solo las suyas; cajero y administrador, todas.

`GET /accounts/1041` → `200` (implementado, T2)
```json
{
  "id": 1041, "ticketNumber": 1041, "table": { "id": 4, "number": 4 },
  "status": "OPEN", "waiterId": 2, "waiterName": "Carlos Pérez", "openedAt": "2026-12-02T18:00:03Z",
  "version": 3, "total": 45000,
  "commands": [{
    "id": 7, "sequence": 1, "sentAt": "2026-12-02T18:02:11Z",
    "items": [
      { "id": 21, "product": "Hamburguesa especial", "quantity": 1, "unitPrice": 28000, "note": "sin cebolla", "status": "IN_PREPARATION" },
      { "id": 22, "product": "Papas fritas", "quantity": 1, "unitPrice": 12000, "note": null, "status": "READY" },
      { "id": 23, "product": "Gaseosa", "quantity": 1, "unitPrice": 5000, "note": null, "status": "DELIVERED" }
    ]
  }]
}
```
`product` y `unitPrice` son los valores congelados al enviar la comanda (RN-08). Los platos `CANCELLED` aparecen en la lista pero no suman al `total`.

`POST /accounts/{id}/request-close` y `POST /accounts/{id}/reopen` no llevan cuerpo y devuelven `200` con la misma forma que `POST /accounts` (`status` nuevo y `version` + 1). Cada cambio de estado sube la `version` de lo cobrable. Con la cuenta en `PAYMENT_REQUESTED` no se admiten comandas (`409 ACCOUNT_NOT_OPEN`, implementado en T4: `POST /accounts/{id}/commands`) y la mesa sigue ocupada hasta que haya cobro. Las dos operaciones bloquean la fila de la cuenta: dos solicitudes simultáneas se serializan y la segunda recibe el error de estado.

Errores de mesa y cuenta (`ProblemDetail`):

| Caso | Respuesta |
|---|---|
| Mesa ocupada (también si la atiende el mismo mesero) | `409 TABLE_OCCUPIED`; `detail` "La mesa 4 la atiende Laura Gómez" y la propiedad `waiter` con el nombre del responsable |
| Mesa desactivada | `409 TABLE_INACTIVE` (el mismo código que `docs/18` define para el pase de mesa) |
| Mesa inexistente | `404` sin `code` |
| `tableId` ausente o no numérico | `400` de validación |
| Cuenta inexistente | `404` sin `code` |
| `GET /accounts/{id}` de una cuenta de otro mesero | `403 NOT_RESPONSIBLE` |
| `request-close` con la cuenta en `PAYMENT_REQUESTED` o `CLOSED` | `409 ACCOUNT_NOT_OPEN` |
| `reopen` con la cuenta que no está en `PAYMENT_REQUESTED` (`OPEN` o `CLOSED`) | `403 TRANSITION_NOT_ALLOWED` (decisión del dueño, 2026-12-05: es una transición que no existe; sin `from`, igual que la cancelación de un plato `DELIVERED` o `CANCELLED`) |
| `request-close` o `reopen` por quien no es el responsable | `403 NOT_RESPONSIBLE` |
| Rol sin acceso (cocina en cualquier ruta de cuentas; cajero y administrador al abrir, pedir el cierre o reabrir) | `403` sin `code`; sin sesión, `401` |

### 3.1 Supervisión de pedidos (ADMIN, Fase 7A, implementado)

| Método y ruta | Rol | Descripción |
|---|---|---|
| `GET /orders?from=&to=&table=&status=` | ADMIN | Comandas enviadas en un rango de días, con sus platos y su estado. Solo lectura |

Reglas reales: `from` y `to` son fechas `AAAA-MM-DD` inclusivas en el día de negocio (America/Bogota); sin ellas se toma el día de hoy. Máximo **31 días** y `from` no puede ser posterior a `to` (`400` en ambos casos). `table` es el número de mesa y `status` un estado de plato (`PENDING`, `IN_PREPARATION`, `READY`, `DELIVERED`, `CANCELLED`); una comanda coincide si alguno de sus platos tiene ese estado, y ambos filtros se aplican sobre todo el rango. La respuesta trae como máximo **300** comandas, de la más reciente a la más antigua: `truncated: true` avisa de que hubo más y hay que acotar el rango o los filtros. `403` a CASHIER, WAITER y KITCHEN (regla por URL en `SecurityConfig` y `@PreAuthorize`), `401` sin sesión.
```json
{ "orders": [ { "commandId": 9, "sequence": 2, "sentAt": "2026-12-02T18:05:00Z", "accountId": 5, "ticketNumber": 12,
    "accountStatus": "OPEN", "tableNumber": 4, "waiterName": "Laura Gómez",
    "items": [ { "id": 22, "product": "Papas fritas", "quantity": 1, "unitPrice": 7000, "note": "sin sal", "status": "READY" } ] } ],
  "truncated": false }
```
La supervisión de cuentas del ADMIN reutiliza `GET /accounts` y `GET /accounts/{id}` de §3, sin acciones de mesero (`403` en `POST /accounts`, `request-close`, `reopen`, `commands` y `PATCH /items/{id}/status`).

## 4. Comandas y platos

| Método y ruta | Rol | Descripción |
|---|---|---|
| `POST /accounts/{id}/commands` | WAITER responsable | Envía comanda. **`Idempotency-Key` obligatoria** |
| `PATCH /items/{id}/status` | KITCHEN / WAITER | Transición de estado |
| `POST /items/{id}/cancel` | WAITER responsable, ADMIN | Cancela plato. Solo con la cuenta `OPEN` (con la cuenta en `PAYMENT_REQUESTED` o `CLOSED` no cancela ningún rol: `409 ACCOUNT_NOT_OPEN`); un plato `DELIVERED` o `CANCELLED` no se cancela por ningún rol: `403 TRANSITION_NOT_ALLOWED`. WAITER responsable (solo `PENDING`; en otro estado `409 REQUIRES_APPROVAL`); ADMIN (`PENDING`, `IN_PREPARATION` o `READY`, directo, sin motivo obligatorio ni flujo de aprobación; DP-04) |
| `GET /kitchen/board` | KITCHEN, ADMIN | Platos activos de cocina, **sin precios** |
| `GET /kitchen/history?shift=current` | KITCHEN, ADMIN | Historial del turno *(fuera de la Fase 5: no implementado)* |

`POST /accounts/1041/commands` — cabecera `Idempotency-Key: 6b1f…`
```json
{ "items": [
  { "productId": 12, "quantity": 1, "note": "sin cebolla" },
  { "productId": 15, "quantity": 1 },
  { "productId": 31, "quantity": 1 }
] }
```
→ `201`
```json
{ "id": 7, "sequence": 1, "accountVersion": 2,
  "items": [ { "id": 21, "status": "PENDING" }, { "id": 22, "status": "PENDING" }, { "id": 23, "status": "READY" } ] }
```
Errores: `409 ACCOUNT_NOT_OPEN` (cuenta en `PAYMENT_REQUESTED`/`CLOSED`), `409 OUT_OF_STOCK` (toda la comanda se rechaza, sin efectos parciales; **solo desde la Fase 4B**, la Fase 5 no valida ni descuenta stock), `403 NOT_RESPONSIBLE`, `400 NOTE_TOO_LONG`.
Reintento con la misma clave → `200` + `Idempotency-Replayed: true` y el mismo cuerpo.

**Implementado (T4).** `POST /accounts/{id}/commands`, solo WAITER responsable de la cuenta y con la cuenta `OPEN`:
- La comanda entra completa o no entra (sin efectos parciales). Una línea tiene `productId`, `quantity` (entero de 1 en adelante, sin tope) y `note` opcional; en blanco equivale a ninguna. Puede haber varias líneas del mismo producto (estados distintos exigen líneas separadas, DP-09).
- `Idempotency-Key` ausente o de más de 80 caracteres → `400`; la misma clave con otro cuerpo → `422`; si la comanda se rechaza (por ejemplo `409 ACCOUNT_NOT_OPEN`), la clave no se consume y puede reutilizarse. La clave es por usuario y por cuenta.
- Dos comandas simultáneas a la misma cuenta se serializan (bloqueo de la fila de la cuenta): las dos son válidas y reciben secuencias distintas; cada una sube la `version` de la cuenta en 1.
- Un plato de cocina (`kind=DISH`) nace `PENDING`; uno que no pasa por cocina (`DIRECT`) nace `READY` y no genera notificación (DP-02). Nombre y precio quedan congelados (RN-08).
- Decisiones del dueño (2026-12-05) para los casos que el contrato no cubría, sin códigos nuevos: producto inexistente → `404` (`NOT_FOUND` del catálogo; como todos los `404` implementados, sin propiedad `code`); producto retirado de la carta o de una categoría inactiva → `422` (igual que `docs/18`); cantidad entera de 1 en adelante, sin tope adicional en esta fase; si un plato es inválido se rechaza toda la comanda. Además: observación de más de 140 caracteres → `400 NOTE_TOO_LONG`; otro mesero → `403 NOT_RESPONSIBLE`; cuenta no `OPEN` → `409 ACCOUNT_NOT_OPEN`.
- **Inventario (Fase 4B, V12).** Al enviar la comanda se descuenta el inventario en la misma transacción, según el modo del producto (`ITEM`: cantidad × unidades por venta; `RECIPE`: cantidad × cantidad de cada línea de la receta; `NONE`: nada). La demanda se suma por artículo antes de verificar; si algún artículo no alcanza se rechaza la comanda completa con `409 INSUFFICIENT_STOCK` (propiedades `itemId`, `itemName`, `required`, `available`, `missing`) y si está inactivo con `409 ITEM_INACTIVE`; en ambos casos no queda comanda ni descuento y la `Idempotency-Key` no se consume. Cada descuento queda como un movimiento `SALE` ligado al plato (`command_item_id`), con clave única `(command_item_id, inventory_item_id, type)`. Cancelar un plato `PENDING`, o una bebida de venta directa (sin cocina) `READY` aún sin entregar, repone exactamente lo descontado con movimientos `SALE_REVERSAL`; un plato de cocina que ya salió de pendiente (en preparación o listo; solo lo cancela un administrador) no repone, y uno `DELIVERED` no se cancela. El cobro y el cierre de la cuenta no tocan el inventario. Los movimientos `SALE`/`SALE_REVERSAL` no se crean a mano (`422`). No validado contra PostgreSQL real. Se publica un evento interno `CommandSentEvent` (`commandId`, `accountId` y por plato `commandItemId`, `productId`, `quantity`) dentro de la transacción; sin suscriptor.
- El tablero de cocina llegó con T5; el evento `kds.command.created` y el resto del canal, con T6 (§7).

**Implementado (T5).** `GET /kitchen/board` (KITCHEN, ADMIN) y `PATCH /items/{id}/status` (KITCHEN, WAITER):
- Tablero: `{ "serverTime": "…", "tickets": [ { "commandId", "sequence", "table", "sentAt", "items": [ { "id", "product", "quantity", "note", "status", "readyAt" } ] } ] }`. Una entrada por comanda, ordenadas por hora de envío; solo platos de cocina en `PENDING`, `IN_PREPARATION` o `READY` (los de venta directa, `DELIVERED` y `CANCELLED` no aparecen). No tiene ningún campo de precio ni de total (CA-15). El estado de la cuenta no afecta al tablero.
- **Aprobado para T8b, Unidad 2 (E6-5; implementado):** cada plato `READY` que tenga notificación agrega el campo aditivo `alert`: `{ "status": "CREATED" | "RECEIVED", "recipient": "Carlos Pérez" }` (`recipient` es el nombre completo del mesero responsable, el mismo que ya recibe cocina en la respuesta del `PATCH`). Se omite en los platos que no están `READY`. `ATTENDED` no aparece en el tablero: coincide con la entrega y el plato sale (el historial de cocina está fuera de la fase). El resto del contrato de T5 no cambia.
- `PATCH` responde `200` con `{ "id", "status" }`; con T6 agrega `notification` cuando el plato pasa a `READY` (ver §7).
- Orden de las validaciones: plato inexistente `404` (sin `code`) → transición que el rol no tiene `403 TRANSITION_NOT_ALLOWED` → `DELIVERED` por quien no es el responsable `403 NOT_RESPONSIBLE` → `from` distinto del estado actual `409 STALE_STATE`. Faltar `from` o `to`, o un estado desconocido, es `400`.
- Dos cocineros simultáneos sobre el mismo plato: la fila del plato se bloquea y solo uno aplica la transición (`200`); el otro recibe `409 STALE_STATE`.
- Sin retrocesos (DP-03) ni cancelación por esta vía: cualquier transición fuera de la tabla de abajo es `403 TRANSITION_NOT_ALLOWED`. Un plato de venta directa nace `READY` y el responsable lo marca `DELIVERED`.
- Las transiciones de preparación y entrega no suben la `version` de la cuenta.

**Implementado (T7).** `POST /items/{id}/cancel` (WAITER responsable o ADMIN), sin cuerpo y sin `Idempotency-Key`:
- Responde `200` con `{ "id", "status": "CANCELLED", "accountVersion" }`; la cancelación cambia lo cobrable, así que sube la `version` de la cuenta en 1 y el plato deja de contar en el total (quedan `cancelled_at` y `cancelled_by`).
- Orden de las validaciones: plato inexistente `404` (sin `code`) → mesero que no es el responsable `403 NOT_RESPONSIBLE` (el ADMIN no está sujeto a esto) → cuenta no `OPEN` `409 ACCOUNT_NOT_OPEN` (cualquier rol, también ADMIN) → plato `DELIVERED` o `CANCELLED` `403 TRANSITION_NOT_ALLOWED` (cualquier rol; cancelar dos veces el mismo plato da esto al segundo) → mesero con un plato que ya no está en `PENDING` `409 REQUIRES_APPROVAL`. Cajero y cocina reciben `403` por ruta; sin sesión, `401`.
- ADMIN cancela directo en `PENDING`, `IN_PREPARATION` y `READY`, incluidos los de venta directa (que nacen `READY`); no hay motivo ni flujo de aprobación (DP-04).
- La cancelación toma los bloqueos en el orden de siempre (cuenta, luego plato): se serializa con comandas, cierres y cambios de estado del mismo plato. Si el cierre gana, la cancelación es `409 ACCOUNT_NOT_OPEN`; si el paso a `READY` va después de la cancelación, es `409 STALE_STATE`.
- Un plato `READY` cancelado descarta su notificación sin pasar a `ATTENDED` (queda `CREATED`/`RECEIVED` en base, pero `GET /notifications`, `GET /waiter/ready-items` y el reenvío por `Last-Event-ID` ya no la incluyen).
- Se emite `kds.item.cancelled` (`itemId`, `table`) a cocina y al mesero responsable de la cuenta, tras confirmarse la transacción; no a otro mesero, cajero ni administrador. No se emite `kds.item.updated` por la cancelación.
- Evento interno `ItemCancelledEvent` (`commandItemId`, `commandId`, `accountId`) dentro de la transacción, sin suscriptor: lo usará la reposición de la Fase 4B. La fase no repone stock.

`PATCH /items/22/status` — solicitud **condicional**:
```json
{ "from": "IN_PREPARATION", "to": "READY" }
```
→ `200`
```json
{ "id": 22, "status": "READY", "notification": { "id": 77, "status": "CREATED", "eventSeq": 214, "recipient": "Carlos Pérez" } }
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
| `POST /cash-sessions` | ADMIN | Abre caja `{ "openingAmount": 100000 }` (0 o más) |
| `GET /cash-sessions/current` | ADMIN | Caja abierta con esperado en efectivo; sin caja abierta, `404 CASH_NOT_OPEN` |
| `POST /cash-sessions/current/movements` | ADMIN | `{ "type":"OUT","amount":20000,"reason":"Compra de hielo" }`. **`Idempotency-Key` obligatoria** (como el cobro): misma clave y mismo cuerpo repite el resultado original con `200` y `Idempotency-Replayed: true` sin registrar otro movimiento; misma clave con otro cuerpo, `422`; claves distintas con el mismo contenido son dos movimientos. Un movimiento rechazado no consume la clave. Sin la cabecera, `400` |
| `PUT /cash-sessions/current/count` | ADMIN | Arqueo por denominaciones `{ "counts":[{"denomination":50000,"quantity":2}], "observations":"" }` |
| `POST /cash-sessions/current/close` | ADMIN | Cierra la caja con el último arqueo vigente |
| `GET /cash-sessions?status=&from=&to=&page=&size=` | ADMIN | Historial de turnos (Fase 7C). `status`: `CLOSED` (por defecto), `OPEN` o `ALL`; cada fila trae `status` y el turno abierto trae el esperado del momento y `closedAt`, `closedBy`, `countedCash`, `difference` y `result` nulos. Los anulados no aparecen |\n| `GET /cash-sessions/movements?from=&to=&type=&sessionId=&page=&size=` | ADMIN | Movimientos de efectivo no anulados de todos los turnos, el más reciente primero; `type` `IN` u `OUT`. Mismos límites de fechas y página que los turnos. Respuesta `{ movements[{id,sessionId,type,amount,reason,userName,createdAt}], page, size, totalElements, totalPages }` |
| `GET /cash-sessions/{id}` | ADMIN | Un turno con sus movimientos y conteo por denominación |
| `GET /reports/sales?month=AAAA-MM` o `?from=&to=` | ADMIN | Informe de ventas (E9-1); sin parámetros, el mes en curso |

**E7 mínimo (E7-1 a E7-4), implementado** (`odd/tasks/e7-pagos-y-cierre-minimo.md`, L4 y L5; validado solo con pruebas unitarias y API simulada, **no** contra una base de datos real). Difiere del borrador original en lo siguiente: JSON en camelCase y ids numéricos (como el resto de la API implementada); sin `confirm_undelivered` ni `receipt` (E7-5 y E7-6, fuera); con `403 CASH_CLOSED` si no hay caja abierta (desde la caja, E8 mínimo); `GET /payment-methods` de solo lectura, para CASHIER y ADMIN, sin `POST`/`PATCH` (E7-7, fuera); no se emiten `account.payment-requested` ni `account.closed`.

`POST /api/v1/accounts/{id}/payment` — solo CASHIER, `Idempotency-Key` obligatoria; solo desde `PAYMENT_REQUESTED`
```json
{ "expectedVersion": 4,
  "lines": [ { "method": "CASH", "amount": 20000 }, { "method": "NEQUI", "amount": 25000, "reference": "NQ123456" } ] }
```
`reference` es opcional en el cuerpo y propia de cada línea: **obligatoria** en `NEQUI`, `DAVIPLATA` y `TRANSFER`, **opcional** en `CARD` y **no admitida** en el efectivo. Se recorta, máximo 60 caracteres y sin caracteres de control. Se guarda en `payment_line.reference` (nullable; los pagos anteriores quedan sin referencia).
→ `201` (réplica con la misma clave y cuerpo: `200` con `Idempotency-Replayed: true`)
```json
{ "paymentId": 55, "account": { "id": 1041, "status": "CLOSED" }, "table": { "id": 4, "status": "FREE" },
  "total": 45000, "lines": [ { "method": "CASH", "amount": 20000 }, { "method": "NEQUI", "amount": 25000, "reference": "NQ123456" } ],
  "paidAt": "2026-12-06T15:00:00Z" }
```
`reference` se omite en las líneas que no la tienen.
Orden de validación, con la cuenta bloqueada: estado, caja (abierta y de la jornada actual), `version`, platos sin entregar, líneas y suma. Errores: `404` cuenta inexistente; `409 ACCOUNT_NOT_OPEN` (ya cerrada); `409 CLOSE_NOT_REQUESTED` (cuenta `OPEN`: el mesero aún no solicitó el cierre); `403 CASH_CLOSED` (sin caja abierta); `409 CASH_CLOSE_REQUIRED` (el turno abierto es de una jornada anterior, RN-18); `409 STALE_ACCOUNT` (la `version` cambió: hay que recargar); `409 UNDELIVERED_ITEMS` (algún plato `PENDING`, `IN_PREPARATION` o `READY`; sin confirmación posible); `400` (monto menor que 1, efectivo en más de una línea, más de 10 líneas, o referencia de más de 60 caracteres o con caracteres de control); `422 PAYMENT_METHOD_INVALID` (medio inexistente o inactivo); `422 PAYMENT_REFERENCE_REQUIRED` (Nequi, Daviplata o transferencia sin referencia); `422 PAYMENT_REFERENCE_NOT_ALLOWED` (efectivo con referencia); un rechazo no guarda ninguna línea; `409 PAYMENT_REFERENCE_REPEATED` (misma referencia en el mismo medio, entre las líneas o contra otro pago activo de la cuenta; incluye `method` y `reference` de la línea rechazada); `409 DUPLICATE_PAYMENT_SUSPECTED` (mismo medio y valor, sin `confirmDuplicate`; sin `previousPaidAt` cuando las dos líneas son de la misma solicitud; `duplicates` lista todos los sospechosos: `{method, amount}` con `previousPaidAt` para un pago anterior, o con `lines` para líneas iguales de la misma solicitud); un medio electrónico puede repetirse, el efectivo no (V25); `409 PAYMENT_MISMATCH` (Σ ≠ total; con total 0 la cuenta se cierra con `lines` vacío); `403` (otro rol).

`GET /api/v1/accounts/{id}/payment` — solo CASHIER (`403` al resto, ADMIN incluido): comprobante del pago registrado, armado solo con lo guardado. `200`
```json
{ "paymentId": 55, "ticketNumber": 1042, "tableNumber": 6, "total": 45000, "paidAt": "2026-12-06T15:00:00Z",
  "lines": [ { "method": "CASH", "methodName": "Efectivo", "amount": 20000 },
             { "method": "NEQUI", "methodName": "Nequi", "amount": 25000, "reference": "NQ123456" } ] }
```
`404` si la cuenta no existe o aún no tiene pago. No incluye datos del establecimiento ni fiscales: el sistema no los guarda. El frontend lo imprime en formato térmico de 80 mm (`@page receipt`) y se lee igual en el teléfono.

**Informe de ventas** (`GET /reports/sales`, portado del informe mensual de La Cava; consultas SQL agregadas sin validar contra PostgreSQL real): `{ period{month,from,to}, accounts, collected, averageTicket, paymentMethods[{code,name,payments,total}], topProducts[{productId,name,units,value}] (10), kitchen{dishes,averageMinutes,maxMinutes} }`. Las cifras salen de los pagos cobrados en el periodo (día de negocio America/Bogota); los productos excluyen platos cancelados; el tiempo de cocina va del envío de la comanda a `ready_at`. Un rango admite máximo 366 días (`400` si lo supera, si falta una fecha, si están invertidas o si `month` no es AAAA-MM). Fuera de alcance: detalle de cuentas, CSV/Excel, resumen de Inicio y comanda imprimible (E9-2).

**Caja y arqueo** (portado de La Cava; validado solo con pruebas unitarias y API simulada, no contra PostgreSQL real). JSON camelCase, pesos enteros. `POST /accounts/{id}/payment` exige caja abierta: sin ella responde `403 CASH_CLOSED`, y el pago queda asociado al turno (`payment.cash_session_id`). Efectivo esperado = base + pagos en efectivo del turno + ingresos − egresos. Denominaciones: 100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50. Errores: `409 CASH_ALREADY_OPEN`; `409 CASH_NOT_OPEN` (movimiento, conteo o cierre sin caja); `422 OUT_ABOVE_EXPECTED`; `400` (concepto vacío o de más de 120, monto < 1, denominación inválida o repetida, cantidad negativa, observaciones de más de 500); `409 COUNT_REQUIRED` (cerrar sin arqueo); `409 COUNT_STALE` (el esperado cambió tras el conteo: guardarlo de nuevo). La diferencia (`difference` = contado − esperado; `result` = `EXACT`, `SHORTAGE` o `SURPLUS`) no bloquea el cierre. **Fase 7B:** la caja es del ADMIN, que abre, registra movimientos, guarda el arqueo, cierra y consulta la caja abierta (pantallas `/caja` y `/arqueo`). CASHIER recibe `403` en todos los endpoints de caja, antes de validar el cuerpo (regla por URL en `SecurityConfig` más `@PreAuthorize`); solo cobra, y su cobro exige una caja abierta por el ADMIN (`403 CASH_CLOSED` si no hay). El ADMIN no cobra. **Fase 7C, historial:** `GET /cash-sessions?from=&to=&page=&size=` sin `status` lista los turnos **cerrados** (con `status=OPEN` o `ALL`, también el abierto; ver la tabla) cuyo día de apertura (America/Bogota) cae en `[from, to]` (fechas `AAAA-MM-DD`, inclusivas; por defecto los últimos 30 días hasta hoy), del más reciente al más antiguo. Máximo 366 días y `size` de 1 a 50 (20 por defecto); `400` si el rango está invertido o lo supera, o si `page`/`size` están fuera de límite. Respuesta: `{ sessions[{id,openedAt,openedBy,closedAt,closedBy,openingAmount,cashSales,cashIn,cashOut,expectedCash,countedCash,difference,result,observations}], page, size, totalElements, totalPages }`. Esperado, contado y diferencia son los guardados al cerrar; ventas, ingresos y egresos se suman de los pagos y movimientos del turno con una consulta por lote (sin N+1); no se reconstruye nada que no esté guardado. El detalle `GET /cash-sessions/{id}` devuelve la forma de `/current` (movimientos y conteo) y `404` si no existe. Solo ADMIN (`403` al resto, antes de validar parámetros). Validado solo con pruebas unitarias y API simulada, no contra PostgreSQL real. Fuera de alcance: conciliación por medio de pago y confirmación de cuentas abiertas al cerrar. **Referencia de transacción por línea:** implementada (ver el cobro arriba y `docs/14` §5, decisión 5); migración `V13__payment_line_reference.sql` aún sin aplicar contra PostgreSQL real.

**Cierre obligatorio (RN-18).** Si el turno abierto es de una jornada anterior (corte `app.cash.business-day-cutoff`, variable `CASH_BUSINESS_DAY_CUTOFF`, `HH:mm` en America/Bogota, 04:00 por defecto; un valor inválido impide arrancar), `POST /accounts/{id}/payment` responde `409`:
```json
{ "status": 409, "code": "CASH_CLOSE_REQUIRED",
  "detail": "La caja del 22/12/2026 no se ha cerrado. El administrador debe cerrarla y abrir un nuevo turno para seguir cobrando." }
```
La fecha es la de apertura en Bogotá. El rechazo deja la cuenta en `PAYMENT_REQUESTED`, no crea pago y no consume la `Idempotency-Key`: tras cerrar y abrir otro turno, la misma clave cobra y el pago queda en el turno nuevo. Ningún otro endpoint se bloquea. La vista del turno (`POST /cash-sessions`, `GET /cash-sessions/current`, `GET /cash-sessions/{id}`, `PUT …/count` y `POST …/close`) incluye `closeRequired` (boolean): `true` solo si el turno está `OPEN` y es de una jornada anterior. Lo calcula el servidor; el cliente no compara fechas.

`GET /api/v1/payment-methods` → `200`: `[{ "code": "CASH", "name": "Efectivo", "isCash": true }]`, solo medios activos, en orden de presentación.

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
data: {"notificationId":77,"itemId":22,"table":4,"product":"Papas fritas","quantity":1,"note":null,"commandId":7,"accountId":1041,"readyAt":"2026-12-02T18:09:40Z"}

: heartbeat
```
- `id` = `eventSeq` monótono por destinatario. Al reconectar el servidor reenvía todo lo que tenga `seq > Last-Event-ID` y aún no `ATTENDED`.
- Heartbeat (comentario `:`) cada 20 s para detectar conexiones muertas y evitar cortes de proxies.
- Cliente: deduplica por `notificationId`; reconexión con *backoff* exponencial (3 s → 30 s) con *jitter*.

**Implementado (T6).** Canal, notificación por plato y recuperación del mesero:
- `GET /stream` (cualquier usuario autenticado, mismo `Authorization: Bearer` que el resto de la API). El navegador no puede poner esa cabecera en un `EventSource`: el cliente (T8 y T10) debe leer el canal con `fetch` y reenviar `Last-Event-ID` a mano. Abre con `retry: 3000`, latido `: heartbeat` cada 20 s. El canal no tiene un tiempo máximo propio, pero se cierra según el ciclo de vida descrito más abajo (vencimiento del JWT, tope por usuario y desactivación). Al reconectar con `Last-Event-ID`, **solo un mesero** recibe primero lo que no vio: sus notificaciones con `eventSeq` posterior, sin atender y de platos no cancelados; un id no numérico se ignora. Sin `Last-Event-ID` no hay reenvío (el cliente usa `GET /notifications`).
- `eventSeq` es la columna de identidad de `notification` (`event_seq`): crece sin retroceder en toda la tabla, por lo que dentro de cada destinatario también está ordenado. Limitación conocida: dos platos que pasan a `READY` casi a la vez reciben su número al insertar y pueden confirmarse en orden inverso; un cliente que reconectó justo entonces podría saltarse el de número menor. No se pierde: `GET /notifications` y `GET /waiter/ready-items` lo recuperan (regla 1 de §7.3).
- Al pasar un plato de cocina a `READY` se crea **una** notificación `ITEM_READY` en `CREATED` para `account.waiter_id`, en la misma transacción del cambio de estado (si una falla, la otra se revierte). Se entrega por el canal solo tras confirmarse la transacción; un cambio rechazado (`409 STALE_STATE`, `403`) no crea ni emite nada. Los platos de venta directa nacen `READY` y no generan notificación (DP-02). Al pasar a `DELIVERED`, su notificación pasa a `ATTENDED` (CA-10).
- `PATCH /items/{id}/status` a `READY` agrega `"notification": { "id", "status", "eventSeq", "recipient" }` (`recipient` es el nombre completo del responsable); en los demás cambios no hay `notification`.
- `GET /notifications?status=CREATED,RECEIVED` (WAITER; por omisión `CREATED,RECEIVED`; un estado desconocido es `400`): lista las suyas, sin platos cancelados, con `id, kind, status, eventSeq, itemId, commandId, accountId, table, product, quantity, note, readyAt, createdAt`. (T8b Unidad 1, implementado: también incluye las `COMMAND_COMPLETE` sin atender; ver más abajo.)
- `POST /notifications/{id}/received` (WAITER): `CREATED → RECEIVED` y responde la notificación. Repetirla, o hacerla sobre una ya `ATTENDED`, no cambia nada y responde `200` con el estado actual; una notificación ajena o inexistente es `404` sin `code`.
- `GET /waiter/ready-items` (WAITER): platos `READY` de sus cuentas no cerradas, del más antiguo al más nuevo, con `itemId, commandId, accountId, table, product, quantity, note, readyAt, notificationId, notificationStatus`. Incluye los de venta directa (sin notificación, esos dos campos en `null`). Se calcula del estado de los platos y no depende del canal (E6-4).
- Eventos emitidos: `item.ready` (mesero responsable; `id` = `eventSeq`; datos `notificationId, itemId, table, product, quantity, note, commandId, accountId, readyAt`), `kds.item.updated` (cocina y administrador; en cada cambio de estado) y `kds.command.created` (cocina; `commandId, sequence, sentAt, table, items[{id, product, quantity, note}]`, sin precios; solo si la comanda tiene platos de cocina). `command.complete`: ver "Aprobado para T8b" más abajo (E6-6, Unidad 1 implementada). `kds.item.cancelled` se emite desde T7 (ver §4); las consultas de T6 ya excluyen los platos `CANCELLED`.

- **Ciclo de vida del canal (implementado, 2026-12-06; corrige el hallazgo M1 de la revisión independiente).** La sesión se valida una sola vez, al abrir el canal; por eso el servidor lo limita: (a) se cierra al vencer el JWT con el que se abrió, comprobado en cada latido de 20 s (puede sobrevivir hasta ~20 s al vencimiento; el cliente que reconecta con el token vencido recibe `401`); (b) cada usuario tiene como máximo **5** canales abiertos, y al abrir otro se cierra el más antiguo; (c) al desactivar a un usuario (`PATCH /users/{id}/active` con `false`) se cierran todos sus canales, una vez confirmado el cambio. No cambia ningún evento, ruta ni código de error. Límites conocidos: restablecer la contraseña no cierra canales y la API no tiene cambio de rol.

**Aprobado para T8b (2026-12-05; Unidades 1 y 2 implementadas).** Cambios aditivos; la base de datos sigue siendo la fuente de verdad y no hay eventos, estados ni endpoints nuevos.
- **Unidad 1, `command.complete` (E6-6, RN-06).** Se evalúa en la misma transacción (a) cuando un plato de cocina pasa a `READY` y (b) cuando se cancela un plato. Se cuentan los platos de la comanda con estado distinto de `CANCELLED` (cada fila de `command_item` es un plato; los de venta directa cuentan, porque nacen `READY`). Se genera **una sola vez** una notificación `COMMAND_COMPLETE` para `account.waiter_id` solo si quedan **al menos 2** platos activos y **todos** están `READY` o `DELIVERED`. Una comanda solo de venta directa nunca la genera (ninguna transición de cocina la dispara). Para no perder el resumen cuando dos platos pasan a `READY` a la vez, la evaluación bloquea antes la fila de la comanda; la unicidad `(kind, command_id)` impide duplicarla.
- **Ciclo de vida de `COMMAND_COMPLETE`:** nace `CREATED`, el cliente la confirma con el mismo `POST /notifications/{id}/received` (`RECEIVED`) y pasa a `ATTENDED` cuando todos los platos activos de la comanda están `DELIVERED` (se evalúa al entregar cada plato).
- **Recuperación y replay (fuente de verdad):** la notificación `COMMAND_COMPLETE` se recupera siempre desde la base de datos, sin depender solo del evento SSE: debe verse en `GET /notifications` (sin atender) y en el reenvío por `Last-Event-ID` (nombre de evento `command.complete`, su propio `eventSeq`), mezclada con las de plato y en el mismo orden de siempre (`eventSeq`, que es lo que usa `Last-Event-ID`). Para ello las consultas de T6 dejan de exigir un plato asociado (hoy el `join` con `command_item` las excluiría).
- **Contrato de `GET /notifications` con T8b:**
  - `kind` distingue `ITEM_READY` de `COMMAND_COMPLETE`.
  - En `COMMAND_COMPLETE`, los campos propios de plato (`itemId`, `product`, `quantity`, `note`, `readyAt`) son `null`; `commandId`, `table` y `sequence` (el número de la comanda en la cuenta, campo nuevo) identifican el resumen; `accountId`, `status`, `eventSeq` y `createdAt` se mantienen. En `ITEM_READY`, `sequence` no se envía.
  - **El cliente discrimina por `kind`:** una `COMMAND_COMPLETE` no se trata como un plato, no entra en la lista de alertas de platos ni en "Listos", y se usa para el banner azul "Comanda N de Mesa M completa". Con el evento `command.complete` ocurre lo mismo.
- **Unidad 2, estado de la alerta en cocina (E6-5).** El tablero lleva `alert` (ver §4). `RECEIVED` llega a cocina reutilizando `kds.item.updated`, con el campo opcional `alert` (`{ "status", "recipient" }`) además de `itemId, status`: se emite al pasar el plato a `READY` (`alert.status = CREATED`) y cuando `POST /notifications/{id}/received` hace efectivamente `CREATED → RECEIVED`; repetir el `received` no emite nada. Se entrega solo tras confirmarse la transacción y, si se pierde, `GET /kitchen/board` lo recupera.

### 7.2 Catálogo de eventos

| Evento | Destinatario | Payload mínimo |
|---|---|---|
| `item.ready` | Mesero responsable | `notificationId, itemId, table, product, quantity, note, commandId, accountId, readyAt` (`id` = `eventSeq`) |
| `command.complete` | Mesero responsable | `notificationId, commandId, accountId, table, sequence` (solo comandas con ≥2 platos activos todos `READY`/`DELIVERED`; `id` = `eventSeq`; T8b Unidad 1, implementado) |
| `kds.command.created` | KITCHEN | `commandId, sequence, sentAt, table, items[{id, product, quantity, note}]` (sin precios; solo si hay platos de cocina) |
| `kds.item.cancelled` | KITCHEN y el mesero responsable del plato (`account.waiter_id`) | `itemId, table` (un plato `READY` cancelado descarta su notificación pendiente; ver §7.3) |
| `table.released` | ADMIN, CASHIER y todos los meseros (el vinculado retira la mesa) | `tableId, table, accountId, waiterId`; las pantallas de mesas y cuentas se refrescan. Al reconectar el canal, todas las pantallas recargan sus datos |
| `account.voided` | ADMIN, CASHIER y todos los meseros | `accountId, tableId`; una cuenta cobrada se anuló: se refrescan mesas, cuentas e informes |
| `cash.voided` | ADMIN y CASHIER | `cashSessionId`; la caja se anuló: ya no hay turno abierto |
| `data.reset` | todos los roles | `{}`; se reiniciaron los datos operativos: todas las pantallas recargan |
| `kds.item.updated` | KITCHEN, ADMIN | `itemId, status` y, con T8b Unidad 2 (implementado), `alert: { status, recipient }` opcional (sincroniza tableros y el estado de la alerta) |
| `account.payment-requested` | CASHIER, ADMIN | `accountId, table, total` |
| `account.closed` | WAITER responsable | `accountId, table` |
| `table.changed` | todos los roles de sala | `tableId, status` |

### 7.3 Reglas del canal

1. **Fuente de verdad = base de datos.** El canal es solo transporte: si se pierde, `GET /notifications` y `GET /waiter/ready-items` reconstruyen el estado.
2. **Sin duplicados.** `UNIQUE(kind, command_item_id)` en `notification` + transición condicional (`409 STALE_STATE`).
3. **Destinatario** = `account.waiter_id` al momento de pasar a `READY`. Si no hay conexión: la notificación queda `CREATED` (DP-12, aprobada para la Fase 5: sin escalamiento automático; la alerta se recupera al reconectar).
4. **Estados:** `CREATED → RECEIVED → ATTENDED`.
5. **Plato `READY` cancelado:** la notificación pendiente (`CREATED` o `RECEIVED`) se descarta y deja de mostrarse (no pasa a `ATTENDED`, no se agregan estados): no aparece en `GET /notifications` ni en `GET /waiter/ready-items`, y no se reenvía por `Last-Event-ID`. La cancelación se comunica con el evento existente `kds.item.cancelled`, sin crear otro. **Destinatario:** además de cocina, el mesero responsable, que es `account.waiter_id` de la cuenta a la que pertenece el plato (el mismo destinatario que recibió `item.ready`; la cuenta no cambia de responsable en la Fase 5). **Retiro sin recargar:** el cliente del mesero identifica la alerta por `itemId` (presente en `item.ready` y en `kds.item.cancelled`), quita el plato de "Listos" y retira su banner si estaba visible; si el `itemId` no corresponde a ninguna alerta ni plato que tenga, ignora el evento. Si el mesero no estaba conectado, no hace falta reenviar nada: al reconectar, `GET /waiter/ready-items` y `GET /notifications` ya excluyen el plato cancelado.
6. **Límite de conexiones:** una pestaña activa por usuario es lo recomendado; varias reciben el mismo evento y deduplican. El servidor admite como máximo 5 canales por usuario: al abrir otro se cierra el más antiguo. El canal también se cierra al vencer el JWT y al desactivar al usuario (ver "Ciclo de vida del canal" en §7.1).
7. **Resumen de comanda (T8b, aprobado):** es una notificación más (`kind = COMMAND_COMPLETE`) con las reglas 1, 2 y 3; se crea una vez por comanda (`UNIQUE(kind, command_id)`) y se evalúa con la fila de la comanda bloqueada. `ATTENDED` cuando todos los platos activos de la comanda están `DELIVERED`.

### 7.4 Limitaciones que el diseño reconoce

- `navigator.vibrate` no existe en iOS Safari ni funciona con la pantalla bloqueada; el sonido requiere un gesto previo del usuario.
- SSE solo funciona mientras la página está viva. Con el navegador en segundo plano o cerrado, los sistemas operativos suspenden la conexión.
- **Alerta in-app ≠ notificación push.** Web Push (Service Worker + permiso del usuario) es una fase aparte, dependiente de plataforma (DP-14).
- HTTP/1.1 limita ~6 conexiones por dominio por navegador; con HTTP/2 no es problema.
- **Limitaciones conocidas de la revisión independiente (U4, 2026-12-05); documentadas, no corregidas y pendientes de decisión del dueño salvo donde se indica:**
  - *M2 (riesgo aceptado temporalmente por el dueño):* el envío por el canal es síncrono y bloqueante desde el hilo que confirma la transacción; un cliente lento o a medio abrir podría retrasar esa petición y los latidos de los demás. Su impacto real no se ha probado.
  - El reenvío por `Last-Event-ID` se calcula antes de registrar la conexión: un evento confirmado justo entre ambos pasos no entra en el reenvío ni se entrega en vivo. Se recupera con `GET /notifications` y `GET /waiter/ready-items`, que el cliente consulta al conectar.
  - Los eventos `kds.*` no llevan `id` y se emiten tras confirmar desde hilos distintos, por lo que dos eventos del mismo plato pueden llegar en otro orden; los clientes de cocina y de mesero se corrigen recargando, y un `item.ready` tardío tras una cancelación puede dejar un banner hasta el siguiente refresco.
  - Un resumen `COMMAND_COMPLETE` ya creado no se retira si después se cancela un plato; queda hasta que todos los platos activos estén `DELIVERED` (decisión de producto pendiente).
  - **D1 sigue pendiente:** el cliente no usa el latido para detectar una conexión inactiva (ver la ficha de la Fase 5).

## 8. Trazabilidad con las reglas

| Regla | Mecanismo en este contrato |
|---|---|
| RN-05 sin notificaciones duplicadas | `from` condicional + `UNIQUE(kind, command_item_id)` |
| RN-16 / H2 | `Idempotency-Key` |
| RN-17 / H1 | `expected_version`, bloqueo de cuenta, `409 ACCOUNT_NOT_OPEN` |
| RP-01 responsable | `403 NOT_RESPONSIBLE` |
| RP-06 | `confirm_undelivered` |
| RP-08 | `OUT_OF_STOCK` + movimientos `SALE` (Fase 4B; la Fase 5 solo publica el evento interno de envío) |

## Cobro por partes (abonos)

Interruptor `app.payments.partial-enabled` (variable `APP_PARTIAL_PAYMENTS_ENABLED`, apagado por defecto). Apagado no se crean abonos parciales; las cuentas que ya tienen abonos se pueden terminar de pagar, anular o cerrar. Saldo = platos no cancelados − abonos activos.

| Método y ruta | Rol | Comportamiento |
|---|---|---|
| `POST /accounts/{id}/payment` | CASHIER | «Cobrar todo»: las líneas suman el saldo; cierra la cuenta. Acepta `confirmDuplicate` |
| `POST /accounts/{id}/payments` | CASHIER | Abono `{expectedVersion, lines, confirmDuplicate?}` con `0 < suma ≤ saldo`; `Idempotency-Key` obligatoria. `201 {paymentId, accountId, accountStatus, amount, balance, version, paidAt, lines}` |
| `GET /accounts/{id}/payments` | CASHIER, ADMIN | `{accountId, status, total, paid, balance, version, partialEnabled, payments[]}` |
| `GET /accounts/{id}/payments/{paymentId}` | CASHIER, ADMIN | Comprobante de un abono, con `accountTotal`, `paidBefore` y `balanceAfter`; cualquier cajero puede reimprimirlo |
| `GET /accounts/{id}/payment` | CASHIER, ADMIN | Comprobante final; con varios abonos agrega `payments[]` |
| `POST /accounts/{id}/close-settled` | CASHIER | Cierra una cuenta que los abonos ya cubren `{expectedVersion}` |
| `POST /corrections/payments/{paymentId}/void` | ADMIN | Anula un abono de una cuenta viva `{expectedVersion, reason}`; su caja debe estar abierta |
| `POST /corrections/accounts/{accountId}/write-off` | ADMIN | Cierra con saldo no cobrado `{expectedVersion, reason}` |
| `GET /cash-sessions/current/open-balances` | ADMIN | Cuentas con abonos y saldo; el cierre de caja las avisa sin bloquear |

`GET /accounts` y `GET /accounts/{id}` agregan `paid` y `balance`; el detalle agrega `partialPaymentsEnabled`.

**Saldo no cobrado:** monto = entregado − abonos activos. Los platos sin entregar se cancelan como al liberar la mesa. Si da 0, la cuenta se cierra como cobrada (`CLOSED`); si es negativo, `409 PAID_EXCEEDS_DELIVERED {delivered, paid, difference}` sin cambios; si es positivo, `CANCELLED` con `written_off_amount`.

**Errores:** `PAYMENT_EXCEEDS_BALANCE`, `PARTIAL_PAYMENTS_DISABLED`, `BALANCE_SETTLED`, `BALANCE_PENDING`, `PAYMENT_REFERENCE_REPEATED`, `DUPLICATE_PAYMENT_SUSPECTED {previousPaidAt, amount, method}`, `BELOW_PAID_AMOUNT`, `ACCOUNT_HAS_PAYMENTS`, `NO_ACTIVE_PAYMENTS`, `PAYMENT_ALREADY_VOIDED`.

**Informes:** recaudado = abonos activos; «cuentas cobradas» y ticket promedio cuentan solo cuentas cerradas; el saldo no cobrado va aparte (`writtenOffAccounts`, `writtenOffTotal`).
