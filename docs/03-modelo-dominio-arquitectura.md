# 03 — Modelo de dominio y arquitectura funcional

> Diseño lógico, sin implementación. Los tipos son indicativos (PostgreSQL como referencia; DP-17 deja abierta la tecnología). Los diagramas usan Mermaid (renderiza en GitHub/VS Code; no requiere dependencias).

## 1. Cuenta, comanda y plato

```mermaid
flowchart LR
  M[Mesa] -->|0..1 activa| A[Cuenta]
  A -->|1..n| C[Comanda]
  C -->|1..n| I[Plato / ítem]
  I -->|referencia| P[Producto]
  I -.->|0..1 por READY| N[Notificación]
  A -->|0..1| PG[Pago]
```

- **Cuenta**: agrupa el consumo de una mesa y es la unidad de cobro.
- **Comanda**: una tanda enviada a cocina en un instante; sirve para agrupar visualmente y para el resumen "comanda completa".
- **Plato (ítem)**: unidad que cocina prepara y cuyo estado cambia de forma independiente.

## 2. Diagrama entidad-relación

```mermaid
erDiagram
  ROLE ||--o{ APP_USER : tiene
  APP_USER ||--o{ ACCOUNT : "es responsable de"
  DINING_TABLE ||--o| QR_CODE : identifica
  DINING_TABLE ||--o{ ACCOUNT : atiende
  ACCOUNT ||--|{ COMMAND : contiene
  COMMAND ||--|{ COMMAND_ITEM : contiene
  CATEGORY ||--o{ PRODUCT : agrupa
  PRODUCT ||--o{ COMMAND_ITEM : "se pide como"
  PRODUCT ||--o| INVENTORY_ITEM : "controla stock"
  INVENTORY_ITEM ||--o{ INVENTORY_MOVEMENT : registra
  COMMAND_ITEM ||--o{ INVENTORY_MOVEMENT : origina
  COMMAND_ITEM ||--o{ NOTIFICATION : genera
  APP_USER ||--o{ NOTIFICATION : recibe
  ACCOUNT ||--o| PAYMENT : "se paga con"
  PAYMENT ||--|{ PAYMENT_LINE : "se compone de"
  PAYMENT_METHOD ||--o{ PAYMENT_LINE : clasifica
  CASH_SESSION ||--o{ PAYMENT : recibe
  CASH_SESSION ||--o{ CASH_MOVEMENT : registra
  CASH_SESSION ||--o| CASH_COUNT : "cierra con"
```

## 3. Entidades

Convenciones: `id` UUID; `created_at`, `updated_at` en todas; `version` (entero, optimista) donde se indica.

| Entidad | Campos clave | Reglas / restricciones |
|---|---|---|
| **role** | `code` (`ADMIN`,`WAITER`,`KITCHEN`,`CASHIER`) | Catálogo fijo en MVP. |
| **app_user** | `name`, `username`, `password_hash`, `role_code`, `active` | `username` único. |
| **dining_table** | `number`, `capacity`, `active`, `version` | `number` único entre activas. **Ocupación derivada**: existe cuenta con `status ≠ CLOSED`. No se guarda `occupied` redundante (evita inconsistencia). |
| **qr_code** | `table_id`, `token`, `active`, `generated_at` | `token` aleatorio opaco (≥128 bits), único; **solo un QR activo por mesa**; regenerar desactiva el anterior. El QR codifica `https://<dominio>/m/<token>`; no contiene datos de negocio. |
| **account** | `table_id`, `ticket_number`, `waiter_id`, `status` (`OPEN`,`PAYMENT_REQUESTED`,`CLOSED`), `opened_at`, `closed_at`, `version` | **Índice único parcial**: una cuenta no cerrada por `table_id`. `ticket_number` desde secuencia continua. **`version` se incrementa solo cuando cambia lo cobrable o el estado de la cuenta** (comanda agregada, plato cancelado, solicitar cierre/reabrir, cerrar). Las transiciones de preparación/entrega (`IN_PREPARATION`, `READY`, `DELIVERED`) **no** la incrementan; de lo contrario el cajero recibiría `STALE_ACCOUNT` falsos cada vez que cocina avanza un plato. |
| **command** | `account_id`, `sequence` (1..n por cuenta), `sent_at`, `sent_by`, `idempotency_key` | `UNIQUE(account_id, idempotency_key)`. Inmutable tras envío. |
| **command_item** | `command_id`, `account_id` (denormalizado para consultas/bloqueo), `product_id`, `product_name`, `unit_price`, `quantity`, `note` (≤140), `status`, `routes_to_kitchen`, `ready_at`, `delivered_at`, `cancelled_at`, `cancelled_by`, `version` | `status ∈ {PENDING,IN_PREPARATION,READY,DELIVERED,CANCELLED}`. Nombre y precio **congelados** (RN-08). `routes_to_kitchen` copiado del producto. Los ítems no-cocina nacen `READY` (RP-02). |
| **category** | `name`, `position`, `active` | |
| **product** | `name`, `category_id`, `price`, `kind` (`DISH`,`DIRECT`), `active`, `inventory_item_id` (nullable), `units_per_sale`, `stock_mode` (`NONE`,`ITEM`,`RECIPE`) | `kind=DISH` → pasa por cocina. `kind=DIRECT` → no pasa. `active` significa solo "publicado en el menú". `inventory_item_id` vincula el producto a un artículo de inventario (varios productos pueden usar el mismo); nulo = "no controlado". `units_per_sale` se expresa en la unidad base del artículo. `stock_mode` (V8, Fase 4A) dice cómo se controla el stock: `NONE` sin control, `ITEM` por vínculo a un artículo, `RECIPE` por receta; es independiente de `kind` y los modos son excluyentes (`409 MODE_CONFLICT`). `track_stock` (V6) está deprecado: ya no se lee ni se escribe. Cambia el 2026-12-04, ver `docs/19`. |
| **inventory_item** | `name` (único sin distinguir mayúsculas), `item_type` (`BEVERAGE`,`INGREDIENT`,`SUPPLY`,`OTHER`), `unit_type` (`UNIT`,`GRAM`,`MILLILITER`), `unit`, `active`, `quantity_on_hand`, `min_stock` (nullable), `version` | Catálogo maestro de artículos; existe sin producto del menú. Cantidades enteras en la unidad base. `quantity_on_hand ≥ 0` (CHECK). `product_id` (V6) está deprecado. Cambia el 2026-12-04, ver `docs/19`. |
| **inventory_movement** | `inventory_item_id`, `type` (`ENTRY`,`EXIT`,`ADJUSTMENT`,`SALE`,`SALE_REVERSAL`), `quantity`, `reason`, `reason_code` (`PURCHASE`,`WASTE`,`OTHER`), `input_quantity`, `input_label`, `command_item_id` (nullable), `user_id`, `at` | **Único** `(command_item_id, type)` → impide descuento doble (R-08). Historial inmutable. |
| **inventory_item_presentation** | `inventory_item_id`, `name`, `base_quantity`, `active` | Presentaciones de compra de un artículo (por ejemplo "bulto de 25 kg"); `base_quantity` en la unidad base, tope 1.000.000; nombre único por artículo (`DUPLICATE_PRESENTATION`). Fase 4A, ver `docs/20`. |
| **recipe_line** | `product_id`, `product_mode`, `inventory_item_id`, `quantity` | Receta de un producto `RECIPE`: de 1 a 30 líneas con artículos activos distintos, cantidad en la unidad base. FK compuesta `(product_id, product_mode)` → `product(id, stock_mode)` que impide recetas en productos que no son `RECIPE`. Fase 4A, ver `docs/20`. |
| **notification** | `command_item_id` (nullable), `command_id` (para resumen), `kind` (`ITEM_READY`,`COMMAND_COMPLETE`), `recipient_id` (mesero responsable), `status` (`CREATED`,`RECEIVED`,`ATTENDED`), `event_seq`, `payload` (JSON snapshot: mesa, plato, observación), `created_at`, `received_at`, `attended_at` | **Único** `(kind, command_item_id)` / `(kind, command_id)` → una notificación por cambio de estado (RN-05). `event_seq` bigserial monótono = id del evento SSE. |
| **payment_method** | `code`, `name`, `active`, `is_cash` | Configurable por ADMIN (`CASH`,`NEQUI`,`DAVIPLATA`,`TRANSFER`,`CARD`, otros). |
| **payment** | `account_id` (único), `cash_session_id`, `total`, `idempotency_key`, `paid_at`, `cashier_id` | `UNIQUE(account_id)` → no hay doble cobro. `UNIQUE(idempotency_key)`. |
| **payment_line** | `payment_id`, `method_code`, `amount` | `Σ amount = payment.total = total de la cuenta` (verificado en la transacción). |
| **cash_session** (caja) | `opened_by`, `opened_at`, `opening_amount`, `closed_at`, `status` | **Una abierta a la vez** (índice único parcial, RP-11). |
| **cash_movement** | `cash_session_id`, `type` (`IN`,`OUT`), `amount`, `concept`, `user_id` | Cobros en efectivo generan movimiento implícito vía `payment_line`. |
| **cash_count** (arqueo) | `cash_session_id`, `expected_cash`, `counted_cash`, `difference`, `counted_by`, `at` | `expected_cash = opening + Σ efectivo cobrado + Σ IN − Σ OUT`, calculado en servidor. |

## 4. Máquinas de estado

### Plato

```mermaid
stateDiagram-v2
  [*] --> PENDING: comanda enviada (DISH)
  [*] --> READY: comanda enviada (DIRECT, sin alerta)
  PENDING --> IN_PREPARATION: KITCHEN
  IN_PREPARATION --> READY: KITCHEN (genera notificación)
  READY --> DELIVERED: WAITER responsable
  PENDING --> CANCELLED: WAITER responsable
  IN_PREPARATION --> CANCELLED: requiere aprobación (DP-04)
  READY --> CANCELLED: requiere aprobación (DP-04)
  DELIVERED --> [*]
  CANCELLED --> [*]
```

### Cuenta

```mermaid
stateDiagram-v2
  [*] --> OPEN: mesero abre
  OPEN --> PAYMENT_REQUESTED: mesero solicita cierre
  PAYMENT_REQUESTED --> OPEN: mesero reabre (DP-05)
  OPEN --> CLOSED: cajero cobra (RP-06)
  PAYMENT_REQUESTED --> CLOSED: cajero cobra
  CLOSED --> [*]
```

### Notificación

`CREATED` (servidor la persistió) → `RECEIVED` (el cliente del mesero confirmó recepción) → `ATTENDED` (el plato pasó a `DELIVERED`). El descarte visual del banner es solo UI y no cambia el estado. Para `COMMAND_COMPLETE` (T8b): `ATTENDED` cuando todos los platos activos de la comanda están `DELIVERED`.

## 5. Arquitectura funcional

```mermaid
flowchart TB
  subgraph Clientes
    W[Mesero - móvil]
    K[Cocina - tablet]
    C[Cajero - PC]
    A[Admin - PC]
  end
  subgraph Backend
    API[API REST]
    SSE[Canal SSE]
    DOM[Dominio: cuentas, comandas, pagos, caja, inventario]
    OUT[Outbox de eventos]
  end
  DB[(Base de datos)]
  W & K & C & A -->|HTTPS REST| API
  API --> DOM --> DB
  DOM --> OUT --> DB
  OUT --> SSE
  SSE -->|text/event-stream| W & K & C
```

Decisiones de arquitectura funcional (propuestas, DP-17):
- **Monolito modular** por módulos M1–M10; sin microservicios para el MVP.
- **Transacción + outbox**: el cambio de estado y el registro del evento/notificación se confirman en la misma transacción; el canal SSE lee de la tabla `notification`. Así no se pierde una alerta si el servidor cae entre el cambio y el envío.
- **SSE y no WebSocket**: el tráfico es unidireccional servidor→cliente; SSE trae reconexión y `Last-Event-ID` de forma nativa.
- **Preparado para recetas**: `product` y `command_item` no dependen de ingredientes. Los ingredientes ya se registran como artículos de inventario (desde el 2026-12-04). Las recetas existen desde la Fase 4A (`recipe_line`, con la cantidad en la unidad base del artículo; ver `docs/20`). Los movimientos de venta (`SALE`/`SALE_REVERSAL`) llegan en la Fase 4B sin cambiar `command_item`; para eso habrá que ampliar `ck_movement_type_reason`.

## 6. Mecanismos de integridad (prevención de H1 y H2)

| Riesgo | Frontend | Backend | Persistencia |
|---|---|---|---|
| Doble clic crea dos comandas | Deshabilitar botón durante el envío | `Idempotency-Key` obligatoria; replay devuelve la original | `UNIQUE(account_id, idempotency_key)` |
| Reintento de red duplica pedido | Misma clave en el reintento | Idem | Idem |
| Cobro vs. nueva comanda (H1) | Mostrar total y `version` al cajero | `SELECT … FOR UPDATE` sobre `account` en ambas operaciones, mismo orden; `expected_version` en pago; estado verificado bajo bloqueo | `version` + CHECK de estado; `UNIQUE(payment.account_id)` |
| Dos meseros, una mesa | Mostrar responsable | Verificar responsable en cada operación | Índice único parcial: una cuenta no cerrada por mesa |
| Descuento de stock doble | — | Movimiento dentro de la misma transacción de la comanda | `UNIQUE(command_item_id, type)` + `CHECK(quantity_on_hand ≥ 0)` |
| Notificación duplicada | Dedup por `event_seq` en el cliente | Transición condicional `UPDATE … WHERE status = :from` (cero filas ⇒ `409`) | `UNIQUE(kind, command_item_id)` |
| Cobro doble | Deshabilitar botón | `Idempotency-Key` en pago | `UNIQUE(payment.account_id)` |

Nota: ocultar/deshabilitar botones es solo ergonomía. Las garantías están en las dos columnas de la derecha.

## 7. Trazabilidad de requisitos

Cada entidad mínima del prompt está cubierta: Usuario (`app_user`), Rol (`role`), Mesa (`dining_table`), QR (`qr_code`), Cuenta (`account`), Detalle de cuenta (derivado: `command_item` agrupa el detalle; no hay tabla separada para evitar duplicar datos — DP-18 si el dueño prefiere una tabla explícita), Comanda (`command`), Plato (`command_item`), Producto, Categoría, Inventario (`inventory_item`), Movimiento (`inventory_movement`), Notificación, Pago (`payment`/`payment_line`), Caja (`cash_session`), Movimiento de caja, Arqueo (`cash_count`).
