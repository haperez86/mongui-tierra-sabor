# 02 — Especificación funcional

> Estado: BORRADOR PARA REVISIÓN. Las reglas con prefijo **RP-** son propuestas (ver `01` §3 y `08`). Las **RC-** son confirmadas.

## 1. Objetivo

Sistema web para operar un restaurante con servicio en mesa: el mesero toma pedidos por mesa, la cocina los prepara plato por plato, el mesero recibe una alerta inmediata cuando un plato está listo, y el cajero cobra y cierra la cuenta. El Administrador configura menú, inventario, mesas, QR, usuarios y medios de pago.

## 2. Alcance del MVP

**Incluido:** roles y permisos; menú (categorías, productos); inventario como catálogo maestro de artículos (bebidas, ingredientes, insumos) con entradas/salidas/ajustes/historial, vinculación opcional de productos del menú y descuento automático para productos vinculados (este último en la Fase 4); mesas y QR; cuentas; comandas con estado por plato y observación; alerta cocina→mesero; pagos con medios independientes; caja (apertura, movimientos, arqueo, historial); reportes básicos.

**Recetas y descuento de ingredientes:** antes excluidos; desde el 2026-12-04 se implementan en la Fase 4 o posterior (ver `docs/01` y `docs/19`).

**Excluido (confirmado):** propina, división de cuentas, múltiples estaciones de cocina.

**Excluido (propuesto, ver DP-14/DP-15):** Web Push con app cerrada, modo offline, facturación electrónica DIAN, impresión térmica (la observación debe poder imprimirse, pero la integración de impresora es fase posterior).

## 3. Roles

`ADMIN`, `WAITER` (Mesero), `KITCHEN` (Preparación/Cocina), `CASHIER` (Cajero). Un usuario tiene un rol (DP-16: ¿puede tener varios?).

## 4. Matriz de permisos

✔ = permitido · — = no · ◐ = condicionado (nota). Es la fuente única: `04`, la demo y `06` deben coincidir.

| Capacidad | ADMIN | WAITER | KITCHEN | CASHIER |
|---|:-:|:-:|:-:|:-:|
| Gestionar usuarios y roles | ✔ | — | — | — |
| Categorías y productos | ✔ | lectura | lectura (sin precios) | lectura |
| Inventario: entradas/salidas/ajustes | ✔ | — | — | — |
| Consultar movimientos de inventario | ✔ | — | — | — |
| Crear/desactivar mesas | ✔ | — | — | — |
| Generar/regenerar/consultar QR | ✔ | — | — | — |
| Ver mapa de mesas libres/ocupadas | ✔ | ✔ | — | ◐ solo la mesa de cada cuenta |
| Identificar mesa por QR | — | ✔ | — | — |
| Abrir cuenta | — | ✔ | — | — |
| Ver cuenta (el administrador solo supervisa: `/cuentas`) | ✔ | ◐ solo las propias (RP-01) | — | ✔ |
| Supervisar pedidos del día o de un rango (`/pedidos`, Fase 7A) | ✔ | — | — | — |
| Agregar comandas a cuenta OPEN | — | ◐ responsable | — | — |
| Observación por plato | — | ✔ | lectura | lectura |
| Cancelar plato en `PENDING` (solo con la cuenta `OPEN`) | ✔ | ◐ responsable | — | — |
| Cancelar plato en `IN_PREPARATION`/`READY` (solo con la cuenta `OPEN`; directo, sin motivo ni aprobación) | ✔ (DP-04) | — (`409 REQUIRES_APPROVAL`) | — | — |
| Ver tablero de cocina | ✔ | — | ✔ | — |
| `PENDING→IN_PREPARATION`, `→READY` | — | — | ✔ | — |
| Marcar `DELIVERED` | — | ◐ responsable | — | — |
| Recibir alerta de plato listo | — | ◐ responsable | — | — |
| Solicitar cierre de cuenta | — | ◐ responsable | — | — |
| Registrar pago y cerrar cuenta | — | — | — | ✔ |
| Configurar medios de pago | ✔ | — | — | — |
| Abrir caja / movimientos / arqueo / cierre | ✔ | — | — | — |
| Historial de caja (`/arqueo/historial`, Fase 7C) | ✔ | — | — | — |
| Reportes | ✔ | — | — | — |

Regla transversal: la cocina **nunca ve precios ni datos de pago**.

**Paridad del administrador (Fase 7).** El menú del ADMIN tiene diez módulos: Dashboard, Cuentas, Pedidos, Caja, Arqueo de caja, Historial de caja, Menú, Inventario, Informes y Usuarios. Mesas y Cocina no están en su menú lateral: el ADMIN llega a ellas desde dos accesos del Dashboard (las rutas `/mesas` y `/cocina` siguen existiendo). El ADMIN supervisa cuentas, pedidos y el tablero de cocina, y administra la caja de principio a fin, pero **no** realiza acciones de mesero ni de cocina (abrir cuentas, solicitar cierre o reabrir, marcar entregado, cambiar estados de cocina) ni cobra. El CASHIER solo consulta las cuentas por cobrar y registra pagos, y su cobro exige una caja abierta por el ADMIN.

## 5. Módulos

| Módulo | Contenido | Roles |
|---|---|---|
| M1 Usuarios y roles | Alta, baja lógica, asignación de rol | ADMIN |
| M2 Menú | Categorías, productos; tipo de producto (`DISH` = plato de cocina, `DIRECT` = venta directa) | ADMIN |
| M3 Inventario | Existencias, entradas, salidas, ajustes, historial; control opcional por producto | ADMIN |
| M4 Mesas y QR | Mesas físicas, token QR, regenerar | ADMIN (consulta WAITER/CASHIER) |
| M5 Cuentas | Abrir, consultar, solicitar cierre, cerrar | WAITER, CASHIER |
| M6 Comandas | Crear, agregar, cancelar plato, estados por plato | WAITER, KITCHEN |
| M7 Alertas | Eventos SSE, notificaciones, recuperación | WAITER (destino), KITCHEN (origen), CASHIER/ADMIN (cierre) |
| M8 Pagos | Registro, medios, comprobante | CASHIER |
| M9 Caja | Apertura, movimientos, arqueo, cierre, historial | ADMIN |
| M10 Reportes | Ventas, productos, medios de pago, tiempos de cocina | ADMIN |

## 6. Conceptos clave: cuenta, comanda, plato

| Concepto | Qué es | Ciclo de vida |
|---|---|---|
| **Cuenta** (`account`) | El consumo total de una mesa desde que se sienta hasta que paga. Una por mesa a la vez. | `OPEN → PAYMENT_REQUESTED → CLOSED` |
| **Comanda** (`command`) | Una tanda de pedido enviada a cocina en un momento. Una cuenta tiene 1..n comandas. | Inmutable una vez enviada; su "estado" se deriva de sus platos. |
| **Plato / ítem** (`command_item`) | Una línea (producto + cantidad + observación). Tiene su propio estado. | `PENDING → IN_PREPARATION → READY → DELIVERED` (o `CANCELLED`) |

Ejemplo — Mesa 4, cuenta #1041: comanda 1 = {Hamburguesa `IN_PREPARATION`, Papas `READY`, Gaseosa `DELIVERED`}; comanda 2 (enviada después) = {Postre `PENDING`}.

## 7. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| RN-01 | Una mesa tiene como máximo una cuenta no cerrada. | Derivada de RC-09 |
| RN-02 | Número de mesa único entre mesas activas. | Propuesta menor |
| RN-03 | Solo se agregan comandas a cuentas `OPEN` (RP-05). | RP-05 |
| RN-04 | El estado de un plato solo avanza por las transiciones permitidas (RC-12, RP-03). | RC-12 / RP-03 |
| RN-05 | Cada paso a `READY` genera **una** notificación por plato, nunca más (idempotencia por plato+evento). | RC-13 |
| RN-06 | Cuando todos los platos activos de una comanda (≥2) están `READY`/`DELIVERED`, se genera un resumen "Comanda completa". Los `CANCELLED` no cuentan; se evalúa al pasar un plato a `READY` y al cancelar uno, y se genera una sola vez (aprobado 2026-12-05, T8b). | RC-13 |
| RN-07 | El total de la cuenta = Σ(precio × cantidad) de platos no `CANCELLED`. Sin propina ni división (RC-07/08). | RC-07/08 |
| RN-08 | El precio se congela en el plato al enviar la comanda; cambios posteriores del menú no alteran cuentas abiertas. | Propuesta menor |
| RN-09 | Productos con control de existencias descuentan stock al enviar (RP-08); stock insuficiente rechaza la comanda completa. **Se implementa en la Fase 4B**; la Fase 5 solo define el evento de envío y no descuenta (ver `odd/tasks/fase-5-cuentas-comandas-cocina.md`). | RP-08 |
| RN-10 | Cancelar un plato `PENDING` repone el stock. **Se implementa en la Fase 4B**; en la Fase 5 la cancelación no repone inventario (ver `odd/tasks/fase-5-cuentas-comandas-cocina.md`). | RP-04/08 |
| RN-11 | El pago exige caja abierta (RP-11) y que Σ pagos = total exacto. | RP-11 |
| RN-18 | **Cierre obligatorio de la caja.** Si el turno abierto pertenece a una jornada anterior a la actual, no se cobra hasta que el administrador lo cierre y abra uno nuevo. La jornada va de la hora de corte a la misma hora del día siguiente (America/Bogota; 04:00 por defecto, `CASH_BUSINESS_DAY_CUTOFF`): **no** es el día calendario. Ejemplo: caja abierta el 22 a las 10:00 cobra el 23 a las 00:30 y a las 03:59, y a las 04:00 queda bloqueada; una abierta el 23 a la 01:30 es de la jornada del 22 y también vence a las 04:00 del 23. Solo se bloquea el cobro: mesas, comandas, cocina, solicitar la cuenta, liberar mesa, correcciones, movimientos, arqueo y cierre siguen. La caja nunca se cierra sola: el arqueo exige conteo físico. | Complementa RN-11 |
| RN-12 | Un pago puede usar varios medios sobre la misma cuenta (RP-07). | RP-07 |
| RN-13 | Cobrar con platos no entregados exige confirmación (RP-06). | RP-06 |
| RN-14 | Cerrar cuenta libera la mesa en la misma transacción. | Derivada |
| RN-15 | Observación: texto libre opcional, máx. 140 caracteres; se muestra en cocina y comanda impresa. | Longitud: propuesta |
| RN-16 | Crear comanda y pagar son idempotentes por `Idempotency-Key`. | Hallazgo H2 |
| RN-17 | Cobrar y agregar comanda a la vez: gana el primero; el segundo recibe `409`. | Hallazgo H1 |

## 8. Flujos principales (resumen; diagramas en `04`)

1. **Configuración** (ADMIN): productos → inventario → mesas → QR.
2. **Atención** (WAITER): login → mesa (lista o QR) → abrir cuenta → agregar platos + observaciones → enviar comanda.
3. **Cocina** (KITCHEN): recibe → `IN_PREPARATION` → `READY` (por plato).
4. **Alerta**: `READY` → notificación al mesero responsable → "¡Pedido listo!" con mesa, plato, observación.
5. **Entrega** (WAITER): `DELIVERED`; puede agregar más comandas.
6. **Cobro** (CASHIER): consulta cuenta → registra pago(s) → comprobante → cierre → mesa libre.

## 9. Flujos alternativos

| ID | Escenario | Comportamiento diseñado | Decisión pendiente |
|---|---|---|---|
| FA-01 | Cancelación de un plato | `PENDING`: el mesero cancela y cocina ve "CANCELADO". La reposición de stock es de la Fase 4B: en la Fase 5 la cancelación no repone inventario. Posterior: el mesero recibe `409 REQUIRES_APPROVAL` y el Admin cancela directamente (también en `PENDING`), sin motivo obligatorio ni flujo de aprobación. Ningún rol cancela un plato `DELIVERED` o `CANCELLED`, ni con la cuenta en `PAYMENT_REQUESTED` o `CLOSED`. | DP-04 |
| FA-02 | Corrección de comanda | No se edita una comanda enviada: se cancela el plato (FA-01) y se agrega uno nuevo. | DP-04 |
| FA-03 | Error al enviar comanda | El carrito se conserva en el dispositivo; el reintento reutiliza la misma `Idempotency-Key`. | — |
| FA-04 | Pérdida de conexión | Cliente muestra "Sin conexión"; SSE reintenta con backoff; al reconectar recupera por `Last-Event-ID`. No se envían comandas sin conexión (no hay offline). | DP-15 |
| FA-05 | Cocina marca READY y el mesero no recibe la alerta | La notificación queda `CREATED`; se recupera al reconectar; el plato aparece en "Listos" (derivado del estado). Si pasa N minutos, se escala al Administrador *(no aplica en la Fase 5: DP-12 aprobada sin escalamiento automático; ver `odd/tasks/fase-5-cuentas-comandas-cocina.md`)*. | DP-12 |
| FA-06 | Dos meseros operan la misma mesa | El segundo recibe `409 TABLE_OCCUPIED` con el nombre del responsable. | DP-01 |
| FA-07 | Dos usuarios modifican la cuenta a la vez | Bloqueo de fila al escribir; las adiciones de comandas se serializan (ambas válidas); transiciones del mismo plato: gana la primera, la segunda recibe `409 STALE_STATE`. | — |
| FA-08 | Cobro mientras se agrega pedido | El cajero cobra con `expected_version`; si la cuenta cambió, `409 STALE_ACCOUNT` y debe revisar; si se cerró, el envío recibe `409 ACCOUNT_NOT_OPEN`. | — |
| FA-09 | Doble clic en "Enviar" | Misma `Idempotency-Key` → una sola comanda; la segunda respuesta devuelve la original (`200`, `Idempotency-Replayed: true`). | — |
| FA-10 | Mesero sin sesión/recargado | Al reabrir, lista "Listos" y notificaciones pendientes se cargan por REST. | — |

## 10. Criterios de aceptación (nivel MVP)

Formato Given/When/Then abreviado. Cada CA tiene su verificación en la demo cuando aplica (ver `09`).

| ID | Criterio | Demo |
|---|---|---|
| CA-01 | Dado un admin, cuando crea la mesa N, entonces aparece libre y se puede consultar su QR. | ✔ |
| CA-02 | Dado un mesero, cuando abre cuenta en mesa libre, entonces la mesa pasa a ocupada y él es responsable. | ✔ |
| CA-03 | Dado otro mesero, cuando intenta abrir cuenta en mesa ocupada, entonces recibe error con el nombre del responsable. | ✔ |
| CA-04 | Dada una cuenta abierta, cuando el mesero envía una comanda con varios platos y observaciones, entonces cocina los recibe con sus observaciones. | ✔ |
| CA-05 | Cuando el mesero hace doble clic en enviar, entonces se crea una sola comanda. | ✔ |
| CA-06 | Cuando cocina cambia un plato, entonces los demás platos no cambian de estado. | ✔ |
| CA-07 | Cuando cocina marca un plato `READY`, entonces el mesero responsable recibe alerta con mesa, plato y observación, con sonido y vibración si el dispositivo lo permite. | ✔ |
| CA-08 | Cuando se intenta marcar `READY` un plato que ya está `READY`, entonces no se genera una segunda notificación. | ✔ |
| CA-09 | Dado un mesero sin conexión, cuando cocina marca `READY` y el mesero reconecta, entonces recibe la alerta una sola vez. | ✔ |
| CA-10 | Cuando el mesero marca `DELIVERED`, entonces la notificación pasa a `ATTENDED` y el plato sale de "Listos". | ✔ |
| CA-11 | Dada una cuenta abierta, cuando se agrega una nueva comanda, entonces el total se actualiza. | ✔ |
| CA-12 | Dado el cajero con la cuenta cargada, cuando otra comanda se agrega antes de cobrar, entonces el cobro falla con `STALE_ACCOUNT`. | ✔ |
| CA-13 | Cuando el cajero registra pagos que suman el total y confirma, entonces la cuenta queda `CLOSED` y la mesa libre. | ✔ |
| CA-14 | Cuando se reintenta el mismo pago, entonces no se registra dos veces. | ✔ |
| CA-15 | Cocina nunca ve precios. | ✔ |
| CA-16 | Producto con control de stock: enviar descuenta; cancelar repone; sin stock rechaza. **Corresponde a la Fase 4B**, no a la Fase 5. | ✔ |
| CA-17 | Arqueo: efectivo esperado = apertura + efectivo cobrado ± movimientos; muestra diferencia con lo contado. | ✔ |
