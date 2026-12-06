# 01 — Descubrimiento y decisiones de negocio

> Estado: BORRADOR PARA REVISIÓN DEL DUEÑO. Nada de lo marcado como **Propuesta** o **Supuesto** es una regla aprobada.
> Fuente de entrada: `docs/00-prompt-diseno.md`. Referencia técnica (solo lectura): La Cava, `docs/05-decisiones.md` y `docs/10-auditoria-flujo-operativo.md` del checkout local el repositorio `la-cava-app` (commit de referencia `32c6b77` verificado: existe y es el ancestro inmediato de HEAD `fa45562`, que solo añade manual de usuario; ver §6).

## 1. Cómo leer este documento

| Etiqueta | Significado |
|---|---|
| **CONFIRMADA** | El dueño la decidió (tabla §3 del prompt). Es regla. |
| **PROPUESTA** | La diseñé yo para completar un hueco. Necesita aprobación. Ver `08-decisiones-pendientes.md`. |
| **SUPUESTO** | Algo que di por cierto para poder diseñar. Si es falso, cambia el diseño. |
| **RIESGO** | Algo que puede salir mal y cómo se mitiga. |

## 2. Reglas confirmadas

| ID | Regla | Origen |
|---|---|---|
| RC-01 | ~~Inventario por **producto vendible** (no por ingrediente).~~ **Cambia (2026-12-04):** el inventario es el catálogo maestro de artículos (bebidas, ingredientes, insumos y otros); el menú vincula productos a artículos de forma opcional. | Prompt §3; decisión del dueño 2026-12-04 |
| RC-02 | ~~Recetas fuera del alcance inicial.~~ **Cambia (2026-12-04):** las recetas se implementan en la Fase 4 o posterior; la Fase 3 no las incluye. | Prompt §3; decisión del dueño 2026-12-04 |
| RC-03 | ~~No se descuentan ingredientes.~~ **Cambia (2026-12-04):** los ingredientes se registran en inventario; su descuento por receta llega con las recetas (Fase 4 o posterior). | Prompt §3; decisión del dueño 2026-12-04 |
| RC-04 | Una sola cocina (sin estaciones). | Prompt §3 |
| RC-05 | El estado se gestiona **por plato/ítem**, no por comanda. | Prompt §3 |
| RC-06 | Observación individual por plato, **campo de texto opcional** (sin módulo de modificadores). | Prompt §3 |
| RC-07 | Sin propina. | Prompt §3 |
| RC-08 | Sin división de cuentas. | Prompt §3 |
| RC-09 | Mesas físicas del restaurante. | Prompt §3 |
| RC-10 | Se contempla identificación/gestión de mesas por QR. | Prompt §3 |
| RC-11 | Cuatro roles: Administrador, Mesero, Preparación/Cocina, Cajero. | Prompt §4 |
| RC-12 | Ciclo de estados del plato: `PENDING → IN_PREPARATION → READY → DELIVERED`. | Prompt §3 |
| RC-13 | Al pasar un plato a `READY`, el mesero responsable recibe alerta inmediata (visual + sonido + vibración si es posible). | Prompt §6 |
| RC-14 | Medios de pago independientes: efectivo, Nequi, Daviplata y otros configurables. | Prompt §4 (y D77 de La Cava) |
| RC-15 | Se puede agregar nuevas comandas a una cuenta abierta. | Prompt §4–5 |
| RC-16 | Restricciones de etapa: sin implementación, sin tocar La Cava, sin despliegues. | Prompt §11 |

## 3. Reglas propuestas (NO aprobadas)

Cada una tiene su ID de decisión en `08-decisiones-pendientes.md`. La demo y los contratos las implementan como **comportamiento provisional** y lo señalan en pantalla.

| ID | Propuesta | Decisión |
|---|---|---|
| RP-01 | Mesero responsable = el que abre la cuenta. Solo él marca `DELIVERED` y solicita cierre. | DP-01 |
| RP-02 | Los productos que no pasan por cocina (ej. gaseosa) nacen en `READY` sin alerta y el mesero los marca `DELIVERED`. | DP-02 |
| RP-03 | Cocina solo avanza hacia adelante (`PENDING→IN_PREPARATION→READY`); no hay retroceso. | DP-03 |
| RP-04 | El mesero cancela un plato solo en `PENDING`. En `IN_PREPARATION` o posterior requiere aprobación del Admin: en la Fase 5 el Admin cancela directamente, sin motivo obligatorio ni flujo de solicitud (ver `odd/tasks/fase-5-cuentas-comandas-cocina.md`). | DP-04 |
| RP-05 | Una cuenta tiene estados `OPEN → PAYMENT_REQUESTED → CLOSED`. En `PAYMENT_REQUESTED` no se agregan comandas; el mesero puede reabrir. | DP-05 |
| RP-06 | El cajero puede cobrar con platos sin entregar solo con confirmación explícita. | DP-06 |
| RP-07 | Un pago puede combinar varios medios (ej. efectivo + Nequi) sobre **una** cuenta. No es división de cuenta (RC-08). | DP-07 |
| RP-08 | El stock de productos con control se descuenta al **enviar** la comanda y se repone al cancelar. | DP-08 |
| RP-09 | Línea de comanda = producto + cantidad + observación; el estado es por línea. Para estados distintos con la misma unidad, se registran líneas separadas. | DP-09 |
| RP-10 | El QR identifica la mesa; no autentica. El mesero debe tener sesión iniciada. | DP-10 |
| RP-11 | Una sola caja abierta a la vez; el cobro exige caja abierta. | DP-11 |
| RP-12 | Si el mesero responsable está desconectado, el evento queda pendiente y se recupera al reconectar; no se reasigna a otro mesero automáticamente. | DP-12 |

## 4. Supuestos

| ID | Supuesto | Si es falso |
|---|---|---|
| S-01 | Cada mesero tiene un celular con navegador moderno y sesión propia. | Habría que diseñar un dispositivo compartido. |
| S-02 | La cocina tiene una pantalla (tablet/PC) siempre encendida. | Habría que priorizar impresión de comandas. |
| S-03 | Hay Wi-Fi estable en el salón; las caídas son esporádicas. | Habría que diseñar modo offline (fuera de alcance). |
| S-04 | Un restaurante, una sede. | Multi-sede cambia el modelo (`sede_id`). |
| S-05 | La comanda impresa es opcional en el MVP; la pantalla de cocina es el canal principal. El prompt menciona "comanda impresa" para la observación. | Habría que añadir una épica de impresión (ver backlog, E9). |
| S-06 | Moneda COP, sin impuestos desglosados en el comprobante. | Habría que modelar IVA/impoconsumo y facturación electrónica. |
| S-07 | El comprobante es un recibo interno, **no** factura electrónica DIAN. | Alcance legal adicional. |

## 5. Riesgos

| ID | Riesgo | Mitigación en el diseño |
|---|---|---|
| R-01 | Repetir el error de La Cava (ocultar mesas/QR/cocina porque el negocio no operaba así). | Las reglas del restaurante están como decisiones explícitas del dueño; los módulos de mesas/cocina son parte del MVP **solo si** el dueño confirma el modelo de servicio en mesa (DP-13). |
| R-02 | Carrera cobro vs. nuevo pedido (hallazgo H1). | Bloqueo de fila de cuenta + versión (`version`) + estado; ver `03` §6 y `06` §5. |
| R-03 | Duplicación por doble clic / reintento (hallazgo H2). | `Idempotency-Key` obligatorio con restricción única en BD. |
| R-04 | Alerta no recibida (navegador suspendido, pérdida de red). | SSE con `Last-Event-ID`, tabla `notification` como fuente de verdad, pantalla "Listos" derivada del estado del plato. |
| R-05 | Vibración no disponible (iOS Safari no soporta `navigator.vibrate`). | Alerta visual y sonora siempre; vibración es un extra. |
| R-06 | Sonido bloqueado por política de autoplay. | Botón "Activar sonido" tras un gesto del usuario al iniciar turno. |
| R-07 | Notificaciones push con la app cerrada no son fiables. | Se diferencia alerta in-app (MVP) de Web Push (fase posterior, DP-14). |
| R-08 | Descuento de inventario doble. | Movimiento de inventario con clave única por (línea de comanda, tipo). |
| R-09 | Sobre-diseño: más estados/roles de los que el negocio usa. | Cada regla propuesta está aislada y es reversible. |

## 6. Diferencias respecto a La Cava

Lectura de `docs/05-decisiones.md` (solo lectura, sin modificar La Cava).

| Tema | La Cava (según decisiones leídas) | Nuevo restaurante | Por qué |
|---|---|---|---|
| Modelo de servicio | D61: la "mesa" pasó a ser la **cuenta por cliente**, sin QR, con nombre y ticket continuo. | Mesas físicas con QR (RC-09/10). | Es un restaurante con servicio en mesa. |
| Mesas y QR | D65: ocultos de la UI. | Visibles y gestionados por el Administrador. | Reversión explícita de D65 para este negocio. |
| Rol Preparación | D64: inactivo; sin aviso "pedido listo". | Activo; la alerta de cocina al mesero es prioritaria. | Reversión explícita de D64. |
| Estados del plato | D63: el mesero marca Listo y Entregado; `IN_PREPARATION` sin uso. | Cocina marca `IN_PREPARATION` y `READY`; mesero marca `DELIVERED`. | RC-12/13. |
| Aviso de cobro | D64: aviso "Cuenta lista para cobrar" a cajero/admin. | Se conserva como evento `account.payment-requested`. | Aprovecha lo que funcionó. |
| Medios de pago | D77: independientes (`CASH`, `NEQUI`, `DAVIPLATA`, `TRANSFER`, `CARD`). | Igual, configurables por el Administrador. | Reutilización. |
| Recetas | D66: cada combo es un producto con su stock, sin recetas. | Cambia desde 2026-12-04 (RC-01 a RC-03): inventario maestro de artículos y recetas en la Fase 4 o posterior. | Reutilización, ajustada. |
| Concurrencia | H1: cobro y pedido simultáneos devuelven 201/201. | Bloqueo + versión + estado (diseño en `03` y `06`). | Corrección de diseño desde el inicio. |
| Idempotencia | H2: doble envío = dos pedidos y doble descuento. | `Idempotency-Key` obligatoria en comanda y pago. | Corrección de diseño desde el inicio. |

Verificación: `32c6b77` existe en el checkout local; HEAD (`fa45562`) está un commit después y solo agrega manual de usuario y video, así que las decisiones leídas coinciden con la referencia. Limitación: leí solo D61–D69 y D77 y H1/H2 (por búsqueda de texto), no los 12 documentos completos; D67–D69 (despliegue/seed) no aplican a esta etapa.

## 7. Decisiones pendientes

Ver `docs/08-decisiones-pendientes.md` (DP-01 … DP-25).

## Cambio de alcance del 2026-12-04: inventario maestro

**Decisión del dueño.** El inventario y el menú son módulos distintos. El inventario es el catálogo maestro de artículos e insumos (nombre, tipo, unidad, estado, existencias y movimientos). El menú no tiene un catálogo propio de existencias: publica productos con nombre visible, descripción, precio, categoría y disponibilidad, y los vincula de forma opcional a un artículo de inventario indicando cuántas unidades se descuentan por venta.

**Qué cambia respecto de RC-01, RC-02 y RC-03.**
- Los ingredientes e insumos se registran en inventario (antes solo se controlaba el producto vendible).
- Las recetas, antes excluidas, se implementan en la Fase 4 o posterior. La Fase 3 no las incluye ni descuenta nada por ventas.
- Los productos del menú sin vinculación pueden venderse sin descuento automático y se identifican como "no controlados".

**Por qué.** El modelo anterior colgaba el inventario del producto de la carta: para registrar un ingrediente había que inventarle un precio y una categoría, y retirar un producto de la carta bloqueaba las entradas y salidas de su existencia. Eso mezclaba presentación comercial con control de existencias.

**Qué se conserva.** El historial de movimientos (inmutable), la idempotencia, las restricciones de existencias y las protecciones de concurrencia. Detalle del modelo y del contrato en `docs/19`.
