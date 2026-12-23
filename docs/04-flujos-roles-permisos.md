# 04 — Flujos y permisos por rol

> Diagramas en Mermaid. La matriz de permisos completa vive en `02-especificacion-funcional.md` §4 (fuente única); aquí se resume por rol y se muestran los flujos.

## 1. Flujo general entre roles

```mermaid
sequenceDiagram
  autonumber
  actor AD as Administrador
  actor ME as Mesero
  actor CO as Cocina
  actor CA as Cajero
  participant SYS as Sistema
  AD->>SYS: Configura menú, inventario, mesas, QR
  ME->>SYS: Login, identifica mesa (lista o QR)
  ME->>SYS: Abre cuenta (queda como responsable)
  ME->>SYS: Envía comanda (platos + observaciones)
  SYS-->>CO: kds.command.created (SSE)
  CO->>SYS: Plato → IN_PREPARATION
  CO->>SYS: Plato → READY
  SYS-->>ME: item.ready (SSE) "¡Pedido listo! Mesa, plato, observación"
  ME->>SYS: Plato → DELIVERED
  ME->>SYS: Agrega nueva comanda a la misma cuenta
  ME->>SYS: Solicita cierre
  SYS-->>CA: account.payment-requested (SSE)
  CA->>SYS: Registra pago(s) con expected_version
  SYS-->>CA: Comprobante, cuenta CLOSED, mesa libre
```

## 2. Administrador

```mermaid
flowchart TD
  A0([Inicio de sesión ADMIN]) --> A1[Dashboard]
  A1 --> A2[Usuarios y roles]
  A1 --> A3[Menú: categorías y productos]
  A1 --> A4[Inventario y movimientos]
  A1 --> A5[Mesas]
  A5 --> A6[Generar / consultar / regenerar QR]
  A1 --> A7[Medios de pago]
  A1 --> A8[Caja: abrir, movimientos, arqueo, cierre e historial]
  A1 --> A9[Reportes]
  A3 -->|marca producto DISH o DIRECT, track_stock| A4
```

**Puede:** M1, M2, M3, M4 (gestión), medios de pago, reportes, administración de la caja (abrir con base inicial, ingresos y egresos, arqueo, cierre e historial de turnos cerrados), cancelación directa de platos en `PENDING`, `IN_PREPARATION` o `READY`, sin motivo obligatorio ni flujo de aprobación, y solo con la cuenta `OPEN` (DP-04; Fase 5). Un plato `DELIVERED` o `CANCELLED` no se cancela.
**Cierre obligatorio (RN-18):** si el turno abierto es de una jornada anterior, Caja, Arqueo de caja y la tarjeta Caja del Dashboard muestran un aviso con la fecha de apertura y el acceso al arqueo. El administrador hace el arqueo, cierra y abre un nuevo turno; mientras tanto nadie cobra. Los roles no cambian: el cajero no ve la caja ni sus montos.
**Menú (Fase 7):** Dashboard, Cuentas, Pedidos, Caja, Arqueo de caja, Historial de caja, Menú, Inventario, Informes y Usuarios. Mesas y Cocina son accesos del Dashboard, no del menú lateral. En Cuentas y Pedidos solo supervisa: ve al mesero responsable y el detalle, sin acciones de mesero.
**No puede:** abrir cuentas, solicitar cierre ni reabrir, marcar entregado, marcar estados de cocina, cobrar.

## 3. Mesero

```mermaid
flowchart TD
  W0([Login WAITER]) --> W1[Mesas: libres / mías / de otros]
  W1 -->|toca mesa libre o escanea QR| W2{Mesa libre?}
  W2 -- Sí --> W3[Abrir cuenta - queda responsable]
  W2 -- No, es mía --> W4[Cuenta abierta]
  W2 -- No, de otro --> W2E[Error 409 TABLE_OCCUPIED con nombre del responsable]
  W3 --> W4
  W4 --> W5[Agregar platos + cantidad + observación]
  W5 --> W6[Enviar comanda - Idempotency-Key]
  W6 -->|ok| W7[Seguimiento por plato]
  W6 -->|error de red| W6E[Conserva carrito, reintenta con la misma clave]
  W7 -->|alerta item.ready| W8[Banner ¡Pedido listo! + sonido + vibración]
  W8 --> W9[Entrega y marca DELIVERED]
  W9 --> W4
  W7 -->|plato PENDING| W10[Cancelar plato]
  W4 --> W11[Solicitar cierre]
  W11 --> W12[PAYMENT_REQUESTED: no más comandas]
  W12 -->|reabrir| W4
```

**Puede:** ver mesas, abrir cuenta, agregar comandas y observaciones, cancelar `PENDING` con la cuenta `OPEN` (después recibe `409 REQUIRES_APPROVAL`), marcar `DELIVERED`, solicitar cierre — **solo en sus cuentas** (RP-01).
**No puede:** ver precios de otras cuentas, cambiar estados de cocina, cobrar, administrar.

## 4. Preparación / Cocina

```mermaid
flowchart TD
  K0([Login KITCHEN]) --> K1[Tablero de comandas - sin precios]
  K1 --> K2[Ticket: Mesa, comanda, tiempo pendiente]
  K2 --> K3[Plato: cantidad, nombre, OBSERVACIÓN resaltada]
  K3 -->|Iniciar| K4[IN_PREPARATION]
  K4 -->|Listo| K5[READY]
  K5 --> K6[Genera notificación al mesero responsable]
  K6 --> K7[Muestra estado de la alerta y el mesero: Creada / Recibida / Atendida]
  K1 --> K8[Historial del turno]
  K3 -.->|plato cancelado por mesero| K9[Se muestra CANCELADO]
```

**Puede:** ver tablero, `PENDING→IN_PREPARATION`, `IN_PREPARATION→READY`, historial del turno.
**No puede:** ver precios o pagos, entregar, cancelar, retroceder estados (RP-03).
En el tablero solo se ven `Creada` y `Recibida` con el nombre del mesero responsable (aprobado 2026-12-05, T8b): `Atendida` coincide con la entrega y el plato sale del tablero; el historial está fuera de la Fase 5.

## 5. Cajero

```mermaid
flowchart TD
  C0([Login CASHIER]) --> C3[Cuentas pendientes]
  C3 --> C4[Detalle: platos, estados, total, version]
  C4 --> C5{Hay platos sin entregar?}
  C5 -- Sí --> C6[Advertencia + confirmación explícita - RP-06]
  C5 -- No --> C7[Registrar pago: uno o varios medios]
  C6 --> C7
  C7 -->|Σ pagos = total y expected_version vigente| C8[Pago + comprobante + CLOSED + mesa libre]
  C7 -->|cuenta cambió| C7E[409 STALE_ACCOUNT: recargar detalle]
  C7 -->|sin caja abierta| C7C[403 CASH_CLOSED: pedir al administrador que abra la caja]
  C7 -->|turno de una jornada anterior| C7D[409 CASH_CLOSE_REQUIRED: pedir al administrador que cierre la caja y abra un nuevo turno]
```

**Puede:** ver cuentas por cobrar y su detalle, consultar los medios de pago y registrar cobros (siempre que el administrador haya abierto la caja y el turno sea de la jornada actual, RN-18). Si el cobro se rechaza por la caja, la cuenta y lo digitado se conservan para reintentar.
**No puede:** abrir, operar, arquear ni cerrar la caja, ni consultar su historial (`403` en todos los endpoints de caja); crear comandas, cambiar estados de platos, configurar medios de pago.

## 6. Flujo de la alerta cocina → mesero (resumen)

Detalle técnico en `06-contratos-api-sse.md` §6.

```mermaid
sequenceDiagram
  actor CO as Cocina
  participant API as API
  participant DB as BD (transacción)
  participant SSE as Canal SSE
  actor ME as Mesero (responsable)
  CO->>API: PATCH item → READY (from=IN_PREPARATION)
  API->>DB: UPDATE … WHERE status=IN_PREPARATION + INSERT notification (única)
  DB-->>API: ok (si 0 filas → 409, sin notificación)
  API-->>CO: 200 + estado de la notificación
  DB->>SSE: event_seq=N item.ready
  SSE-->>ME: event: item.ready (id: N)
  ME->>API: POST /notifications/N/received
  Note over ME: Banner + sonido + vibración (si disponible)
  ME->>API: PATCH item → DELIVERED
  API->>DB: notification → ATTENDED
```

Si el mesero está desconectado: el evento queda en `CREATED`; al reconectar, el navegador envía `Last-Event-ID` y el servidor reenvía lo pendiente.

## 7. Interacciones entre roles

| Desde → Hacia | Evento | Canal |
|---|---|---|
| Mesero → Cocina | Comanda creada, plato cancelado | SSE `kds.*` |
| Admin o mesero → Mesero responsable | Plato cancelado (retira su alerta y su plato de "Listos") | SSE `kds.item.cancelled` |
| Cocina → Mesero | Plato listo, comanda completa | SSE `item.ready`, `command.complete` |
| Mesero → Cajero/Admin | Cierre solicitado | SSE `account.payment-requested` |
| Cajero → Mesero | Cuenta cerrada (mesa libre) | SSE `account.closed` |
| Admin → todos | Mesa creada/desactivada, QR regenerado | SSE `table.changed` |
