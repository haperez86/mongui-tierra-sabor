# 13 · Comparativo funcional: La Cava vs. Monguí Tierra y Sabor

> **Actualización:** la columna «Monguí después» refleja la demo tras aplicar el plan (`docs/14`); el detalle de pruebas está en `docs/15-informe-pruebas-paridad.md`.

> Entregable de la auditoría de paridad funcional. Compara lo que **La Cava implementa de verdad** (código y documentación en el commit `32c6b77`) con lo que **la demo de Monguí hace hoy** (commit de partida `dde8d31`, archivo `demo/restaurante-demo.html`). El plan de ajuste está en `docs/14-plan-paridad-funcional.md`.

Nota de numeración: la solicitud pedía `docs/10` y `docs/11`, pero esos números ya existen (`10-rediseno-visual-propuestas.md`, `11-demo-flujos-admin-qr.md`). Para no sobrescribir nada se numeran 13 y 14. `docs/12-comparacion-inventario-la-cava.md` queda como insumo de este documento.

## 1. Alcance y método

- **Fuente La Cava:** repositorio `la-cava-app` en el commit `32c6b77` (backend Spring, frontend Angular, `docs/05-decisiones.md`). Se revisó el código, no solo los nombres de los módulos. El código manda sobre la documentación cuando difieren; las diferencias se anotan.
- **Fuente Monguí:** la demo HTML tal como estaba antes de este ajuste, más `docs/00`–`docs/12`. Se verificó cada acción (`data-act`) de la demo: todas tienen una función asociada, no hay botones huérfanos.
- **Regla de estado (S5):** una funcionalidad solo se marca **COMPLETO** si la demo la ejecuta con datos simulados. Si solo existe como texto o dibujo, es **PARCIAL** o **AUSENTE**.
- **No se modificó La Cava.** Solo lectura. La evidencia usa rutas abreviadas: `B` = `backend/src/main/java/co/lacava/gestion`, `F` = `frontend/src/app`, `D` = `docs`.
- **Capturas:** el mensaje mencionaba dos capturas adjuntas (inventario de Monguí y de La Cava). No llegaron. Se reemplazan por la inspección directa del código y de la app local ya revisada en `localhost:4201/inventario`.

## 2. Resumen de la matriz

Se compararon **122 funcionalidades** en 10 módulos.

| Estado | La Cava | Monguí actual (antes) | Monguí después |
|---|---:|---:|---:|
| COMPLETO | 98 | 52 | 106 |
| PARCIAL | 9 | 28 | 3 |
| AUSENTE | 10 | 38 | 9 |
| NO APLICA | 4 | 4 | 4 |
| POR VALIDAR | 1 | 0 | 0 |
| **Total** | **122** | **122** | **122** |

Monguí por módulo, antes → después:

| Módulo | COMPLETO | PARCIAL | AUSENTE | NO APLICA | POR VALIDAR | Total |
|---|---:|---:|---:|---:|---:|---:|
| A · Dashboard | 4 → 11 | 4 → 1 | 4 → 0 | 0 → 0 | 0 → 0 | 12 |
| B · Mesas y cuentas | 12 → 14 | 1 → 0 | 3 → 2 | 0 → 0 | 0 → 0 | 16 |
| C · Pedidos y comandas | 8 → 15 | 4 → 0 | 4 → 1 | 0 → 0 | 0 → 0 | 16 |
| D · Menú y productos | 6 → 12 | 3 → 0 | 4 → 1 | 0 → 0 | 0 → 0 | 13 |
| E · Inventario | 9 → 15 | 4 → 1 | 3 → 0 | 4 → 4 | 0 → 0 | 20 |
| F · Medios de pago | 3 → 9 | 1 → 0 | 5 → 0 | 0 → 0 | 0 → 0 | 9 |
| G · Caja | 4 → 9 | 2 → 0 | 3 → 0 | 0 → 0 | 0 → 0 | 9 |
| H · Arqueo e historial | 0 → 6 | 3 → 0 | 4 → 1 | 0 → 0 | 0 → 0 | 7 |
| I · Usuarios y permisos | 5 → 7 | 2 → 0 | 2 → 2 | 0 → 0 | 0 → 0 | 9 |
| J · Reportes | 1 → 8 | 4 → 1 | 6 → 2 | 0 → 0 | 0 → 0 | 11 |

Lectura rápida: las brechas reales están en **caja y arqueo** (cierre, movimientos, denominaciones, historial), **reportes** (cifras fijas en vez de datos reales), **menú** (editar producto y categorías) y **trazabilidad de pagos** (referencia y vuelto). En sentido contrario, Monguí ya supera a La Cava en estados por plato, versión de cuenta, reapertura de cuentas, medios de pago configurables y reinicio de contraseña.

## 3. Matriz comparativa

Cada fila trae un identificador para poder referenciarla desde el plan. La columna **Recomendación** usa: REUTILIZAR (ya está y sirve), ADAPTAR (existe en La Cava, se ajusta a Monguí), NUEVO (no existe en La Cava), MANTENER Monguí (Monguí ya es mejor o la regla aprobada manda), EXCLUIR (no aplica, justificado), VALIDAR (decide el dueño). La última referencia `U#` indica la unidad del plan donde se implementa.

### A. Dashboard

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| A1 | Dashboard | Ventas cobradas hoy (+ nº de facturas) | **COMPLETO** — B/reports/DashboardService:177; F/features/dashboard/dashboard-page.html:13 | **PARCIAL** — demo: salesToday() en Resumen; sin nº de comprobantes | Monguí muestra el valor pero no cuántos comprobantes | ADAPTAR: agregar el conteo de comprobantes · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| A2 | Dashboard | Pedidos activos (+ listos para recoger) | **COMPLETO** — ReportQueries:42-47; html:18 | **COMPLETO** — demo: "Platos en cocina" (cuenta por plato, no por pedido) | Unidad distinta (plato vs pedido), por regla aprobada | REUTILIZAR (ya adaptado) | **COMPLETO** — Sin cambios |
| A3 | Dashboard | Cuentas abiertas (+ con pedidos listos) | **COMPLETO** — DashboardService:181,186; html:23 | **COMPLETO** — demo: "Cuentas activas" | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| A4 | Dashboard | Por cobrar (suma de consumo abierto + nº de cuentas) | **COMPLETO** — ReportQueries:60-67; html:28 | **AUSENTE** — No existe | Falta el valor pendiente de cobro | ADAPTAR: tarjeta "Por cobrar" con la suma de cuentas abiertas · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| A5 | Dashboard | Panel de cuentas abiertas con etapa, mesero y total | **COMPLETO** — html:93-116 ("Ver todas") | **PARCIAL** — demo: "Así está el salón" (mesas con estado, sin total por cuenta) | Falta total y etapa por cuenta | ADAPTAR: total y mesero por mesa ocupada · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| A6 | Dashboard | Actividad reciente (últimos 6 pedidos) | **COMPLETO** — DashboardService:153,182; html:118 | **AUSENTE** — No existe | Sin feed de actividad | ADAPTAR: últimas comandas con estado por plato · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| A7 | Dashboard | Producto más vendido del mes | **COMPLETO** — DashboardService:197-202; ReportQueries:73-83 | **AUSENTE** — No existe | Sin indicador de producto estrella | NUEVO en demo: calculado desde comprobantes · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| A8 | Dashboard | Alertas de inventario: agotados, por vencer, lotes vencidos (solo ADMIN, con enlace filtrado) | **COMPLETO** — DashboardService:203-205; html:52-87 | **PARCIAL** — demo: agotados y stock bajo (sin enlace filtrado) | "Por vencer" y "vencidos" no aplican sin lotes | ADAPTAR: enlazar a Inventario filtrado; excluir vencimientos (ver E-NA) · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| A9 | Dashboard | Mesas ocupadas / estado de salón | **NO APLICA** — D65 las ocultó (ReportQueries.tableOccupancy es código muerto) | **COMPLETO** — demo: "Mesas ocupadas", "Así está el salón" | La Cava es plazoleta con cuentas de cliente; Monguí es servicio en mesa | MANTENER Monguí (regla aprobada) | **COMPLETO** — Sin cambios |
| A10 | Dashboard | Dashboard disponible para el cajero | **COMPLETO** — ReportController:47 (ADMIN, CASHIER); app.routes:20 | **AUSENTE** — El cajero no tiene Resumen (solo Cuentas y Caja) | En La Cava el cajero ve ventas, pedidos y por cobrar (sin alertas de inventario) | VALIDAR con el dueño; propuesta: Resumen reducido para el cajero · U4 | **COMPLETO** — Resumen reducido para el cajero, pendiente de aprobación (docs/14 §5) |
| A11 | Dashboard | Actualización en vivo (SSE order-changed, reconexión) | **COMPLETO** — sse-client.ts:159,167; dashboard-page.ts:192 | **PARCIAL** — demo: re-render al ejecutar acciones; sin canal en vivo (es simulación) | La demo no tiene servidor | NO APLICA en demo; contrato en docs06 | **PARCIAL** — Sin cambios |
| A12 | Dashboard | Atajos rápidos a módulos | **PARCIAL** — enlaces desde cada tarjeta y "Ver todas" | **COMPLETO** — demo: acción go (Ver inventario, Ver cuentas…) | Equivalente | REUTILIZAR | **COMPLETO** — Sin cambios |

### B. Mesas y cuentas

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| B1 | Mesas y cuentas | Crear mesa con número único | **COMPLETO** — B/tables/TableController:50; TableService:103 (UI sin enrutar, D65) | **COMPLETO** — demo: addTable() (DUPLICATE) | Equivalentes; en La Cava la UI está oculta | REUTILIZAR | **COMPLETO** — Sin cambios |
| B2 | Mesas y cuentas | Activar / desactivar mesa | **COMPLETO** — PATCH /tables/{id}/active (TableController) | **AUSENTE** — No existe | Monguí no puede retirar una mesa del salón | ADAPTAR: desactivar mesa sin cuenta abierta · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| B3 | Mesas y cuentas | QR firmado por mesa + PIN de 4 dígitos + regenerar | **COMPLETO** — TableTokenService:28-67 (HMAC-SHA256); rotate-token | **COMPLETO** — demo: qr MONGUI:MESA:n:TOKEN, pin, regenerateQr() | El token real se firma en servidor (docs06); en demo es simulado | REUTILIZAR | **COMPLETO** — Sin cambios |
| B4 | Mesas y cuentas | Bloqueo por intentos de PIN (5 fallos) | **COMPLETO** — PinAttemptService (D36, 15 min) | **COMPLETO** — demo: scanPin() PIN_LOCKED a los 5 | Equivalentes (demo sin ventana de 15 min) | REUTILIZAR | **COMPLETO** — Sin cambios |
| B5 | Mesas y cuentas | Hoja QR imprimible A4 | **COMPLETO** — F/features/tables/qr-sheet.ts (sin enrutar) | **COMPLETO** — demo: qrSheetHtml(), printQr(); 6 por hoja con PIN | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| B6 | Mesas y cuentas | Escaneo / resolución de mesa por el mesero (código o número+PIN) | **COMPLETO** — POST /tables/resolve; qr-scan-dialog.ts (sin enrutar) | **COMPLETO** — demo: scanQr(), scanPin() en perfil Mesero | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| B7 | Mesas y cuentas | Pase de mesa firmado con vigencia (tablePass 4 h) | **COMPLETO** — TablePassService:31 (D37) | **AUSENTE** — No existe | Sin vigencia de la lectura del QR | VALIDAR: simulación opcional; el contrato va en docs06 · U7 | **AUSENTE** — No implementado: la vigencia del pase de mesa queda en el contrato (docs/06); se simula solo si el dueño lo pide (docs/14 §5, punto 13) |
| B8 | Mesas y cuentas | Mesas disponibles/ocupadas con responsable | **NO APLICA** — Cuentas de cliente con ticket (D61, HU-35); no hay mesas visibles | **COMPLETO** — demo: mesa ocupada muestra responsable (TABLE_OCCUPIED) | Modelo distinto; Monguí usa mesas físicas (S6) | MANTENER Monguí | **COMPLETO** — Sin cambios |
| B9 | Mesas y cuentas | Cuenta de cliente por nombre con ticket secuencial | **NO APLICA** — POST /tables/tabs; tab_ticket_seq | **AUSENTE** — No aplica | Es el modelo de plazoleta que no se debe recuperar (S4) | EXCLUIR (justificado) | **AUSENTE** — Sin cambios |
| B10 | Mesas y cuentas | Asignación de mesero | **PARCIAL** — Por pedido: A y C eligen mesero (OrderService:146); no hay dueño de cuenta | **COMPLETO** — demo: el mesero que abre la cuenta es el responsable (RP-01) | Regla aprobada distinta (responsable único) | MANTENER Monguí | **COMPLETO** — Sin cambios |
| B11 | Mesas y cuentas | Apertura de cuenta | **COMPLETO** — POST /tables/tabs | **COMPLETO** — demo: openAccount() | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| B12 | Mesas y cuentas | Solicitud de cierre / cuenta en caja | **AUSENTE** — No existe: la cuenta se cierra al cobrar | **COMPLETO** — demo: requestClose(), PAYMENT_REQUESTED | Mejora propia de Monguí (docs04) | MANTENER Monguí | **COMPLETO** — Sin cambios |
| B13 | Mesas y cuentas | Reabrir / recuperar cuenta | **AUSENTE** — No existe (el "reopening" de arqueo-page.ts es de caja) | **COMPLETO** — demo: reopenAccount() | Monguí es más completo | MANTENER Monguí | **COMPLETO** — Sin cambios |
| B14 | Mesas y cuentas | Consulta de consumo de la cuenta | **COMPLETO** — GET /tables/{id}/account; GET /billing/open-accounts | **COMPLETO** — demo: vista de cuenta por rol | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| B15 | Mesas y cuentas | El mesero solo ve sus cuentas y valores | **POR VALIDAR** — GET /tables/tabs lista todas; el filtro por dueño es solo del front (waiter-tabs.ts:91) | **COMPLETO** — demo: tableTotalVisibleTo(); RP-01 | En La Cava el backend devuelve la cuenta completa al mesero | MANTENER Monguí; señalar el riesgo en La Cava (no se modifica) | **COMPLETO** — Sin cambios |
| B16 | Mesas y cuentas | Facturas emitidas del día con reimpresión | **COMPLETO** — GET /billing/bills; F/features/billing/issued-bills.ts | **PARCIAL** — demo: lista de comprobantes en Caja; sin reimpresión | Falta imprimir el comprobante | ADAPTAR: botón Imprimir en comprobante · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |

### C. Pedidos y comandas

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| C1 | Pedidos y comandas | Crear pedido con cantidades (1–999) y validaciones | **COMPLETO** — OrderService.create:131-198; checks :372+ | **PARCIAL** — demo: sendCommand(); sin tope de cantidad | Falta validar cantidad entera 1–999 | ADAPTAR: validar cantidad · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| C2 | Pedidos y comandas | Observación por ítem (≤80) y general (≤140) | **COMPLETO** — OrderService validaciones por campo | **PARCIAL** — demo: nota por plato sin límite; docs06 exige NOTE_TOO_LONG (≤140) | Falta límite de la observación por plato | ADAPTAR: límite 140 por plato (docs06) · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| C3 | Pedidos y comandas | Estados del pedido | **PARCIAL** — OrderStateMachine: por PEDIDO (PENDING→READY→DELIVERED; IN_PREPARATION ya no se usa) | **COMPLETO** — demo: por PLATO PENDING→IN_PREPARATION→READY→DELIVERED (+CANCELLED) | Regla aprobada: estado individual por plato | MANTENER Monguí | **COMPLETO** — Sin cambios |
| C4 | Pedidos y comandas | Cancelación con motivo obligatorio (1–120) | **COMPLETO** — OrderService:208-233; solo A y C y solo PENDING | **PARCIAL** — demo: cancelItem(); motivo opcional; mesero cancela PENDING propio, admin el resto (DP-04) | Quién cancela difiere por decisión aprobada; falta exigir motivo | ADAPTAR: motivo obligatorio 1–120 · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| C5 | Pedidos y comandas | Corrección / edición de un pedido | **AUSENTE** — No existe (no hay PUT/PATCH en /orders) | **AUSENTE** — No existe | Ninguno la tiene; la corrección es cancelar y reenviar | NO AGREGAR (sin justificación funcional) | **AUSENTE** — Sin cambios |
| C6 | Pedidos y comandas | Historial de pedidos con filtros (estado, texto, desde, hasta) y paginado | **COMPLETO** — OrderQueryService; OrderController:62-79 | **PARCIAL** — demo: pestañas por estado + búsqueda; sin fechas ni paginado | Faltan rango de fechas y "ver más" | ADAPTAR: rango de fechas y paginado · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| C7 | Pedidos y comandas | Idempotencia en creación de comandas | **COMPLETO** — IdempotencyService (V14), opcional; Idempotency-Replayed | **COMPLETO** — demo: sentKeys; el reintento no duplica (docs06) | En Monguí la clave es obligatoria | REUTILIZAR (mantener prueba) | **COMPLETO** — Sin cambios |
| C8 | Pedidos y comandas | Protección ante doble envío en la interfaz | **COMPLETO** — order-dialog.ts:156,217 (submitting) | **COMPLETO** — demo: S.sending | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| C9 | Pedidos y comandas | Versión de cuenta y concurrencia cobro/pedido | **PARCIAL** — @Version en pedidos (409 CONCURRENT_UPDATE); el cobro bloquea filas, sin STALE (billing) | **COMPLETO** — demo: version + STALE_ACCOUNT + ACCOUNT_LOCKED (docs02 CA-12) | Monguí es más estricto que La Cava | REUTILIZAR (mantener pruebas) | **COMPLETO** — Sin cambios |
| C10 | Pedidos y comandas | Rechazo total por stock insuficiente o producto no disponible | **COMPLETO** — 422 con productId, available (OrderService:172) | **COMPLETO** — demo: NO_STOCK / INACTIVE | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| C11 | Pedidos y comandas | Alerta al mesero cuando un plato está listo | **COMPLETO** — ORDER_READY por pedido; notificaciones persistentes | **COMPLETO** — demo: notificaciones CREATED/RECEIVED/ATTENDED, reconexión sin duplicados | Monguí alerta por plato (regla aprobada) | REUTILIZAR | **COMPLETO** — Sin cambios |
| C12 | Pedidos y comandas | Aviso a cocina de comanda nueva | **COMPLETO** — notifyOrderCreated:75-82 (ORDER_CREATED a rol P) | **AUSENTE** — El tablero se refresca; no hay aviso ni sonido de comanda nueva | La cocina no se entera de comandas nuevas sin mirar | ADAPTAR: alerta de "Nueva comanda" en Cocina · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| C13 | Pedidos y comandas | Reenviar aviso de "listo" (notify-again) | **COMPLETO** — NotificationController notify-again (P, A) | **AUSENTE** — No existe | Si el mesero no reacciona, cocina no puede insistir | ADAPTAR: "Reenviar aviso" en Cocina · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| C14 | Pedidos y comandas | Tablero de cocina | **PARCIAL** — GET /kitchen/board; kitchen-page.ts (de uso inactivo, D64) | **COMPLETO** — demo: tickets por estado, antigüedad y urgencia | Cocina es central en Monguí | REUTILIZAR | **COMPLETO** — Sin cambios |
| C15 | Pedidos y comandas | Comanda impresa en cocina | **COMPLETO** — F/features/kitchen/comanda-ticket.ts | **AUSENTE** — No existe | Sin tirilla de comanda | ADAPTAR: imprimir comanda · U6 | **COMPLETO** — Implementado en U6; cubierto por la autoprueba |
| C16 | Pedidos y comandas | Marcar entregado (mesero) | **COMPLETO** — /deliver (M, A) | **COMPLETO** — demo: deliverItem() | Equivalentes por plato | REUTILIZAR | **COMPLETO** — Sin cambios |

### D. Menú y productos

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| D1 | Menú y productos | Categorías: crear, editar, activar/desactivar, borrar solo sin productos | **COMPLETO** — B/menu/api/CategoryController:47-62; CategoryService:112; F/features/menu/category-dialog.ts | **AUSENTE** — Categorías fijas (Platos típicos, Acompañamientos, Bebidas) | Sin administración de categorías | ADAPTAR: pestaña Categorías (nombre único ≤40, descripción ≤120) · U2 | **COMPLETO** — Implementado en U2; cubierto por la autoprueba |
| D2 | Menú y productos | Crear producto con categoría elegida, precio y descripción | **COMPLETO** — ProductRequests:20-56 | **PARCIAL** — demo: addProductDef(); categoría fija por tipo; sin descripción | Falta elegir categoría y describir | ADAPTAR · U2 | **COMPLETO** — Implementado en U2; cubierto por la autoprueba |
| D3 | Menú y productos | Editar producto (nombre, precio, categoría, descripción) | **COMPLETO** — PUT /products/{id} (solo A) | **AUSENTE** — No existe (solo activar/desactivar) | El administrador no puede corregir un precio | ADAPTAR: formulario Editar · U2 | **COMPLETO** — Implementado en U2; cubierto por la autoprueba |
| D4 | Menú y productos | Nombre único sin distinguir mayúsculas | **COMPLETO** — ProductService:120,139; índice V3:27 | **AUSENTE** — addProductDef no valida duplicados | Permite productos repetidos | ADAPTAR · U2 | **COMPLETO** — Implementado en U2; cubierto por la autoprueba |
| D5 | Menú y productos | Activar / desactivar ("Retirar de la carta") | **COMPLETO** — PATCH /products/{id}/active | **COMPLETO** — demo: toggleProductActive() | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| D6 | Menú y productos | Estados con motivo: Retirado / Fuera de temporada / Agotado | **COMPLETO** — ProductState.java; ProductView:30-36 (orderable, blockReason) | **PARCIAL** — demo: Disponible / No disponible; "quedan N" en bebidas | Falta mostrar el motivo (Retirado, Agotado) | ADAPTAR: estado con motivo · U2 | **COMPLETO** — Implementado en U2; cubierto por la autoprueba |
| D7 | Menú y productos | Búsqueda por nombre y proveedor, filtros categoría/estado, orden y paginado | **COMPLETO** — ProductService.search:63-82 | **PARCIAL** — demo: búsqueda por nombre, categoría y estado | Falta proveedor, orden y paginado | ADAPTAR: orden por nombre/precio · U2 | **COMPLETO** — Implementado en U2; cubierto por la autoprueba |
| D8 | Menú y productos | Temporada ("Disponible hasta") | **COMPLETO** — ProductRequests (seasonName, seasonUntil) | **AUSENTE** — No existe | Sirve a platos de temporada; el dueño no lo ha pedido | VALIDAR con el dueño | **AUSENTE** — Sin cambios |
| D9 | Menú y productos | Clasificación cocina vs venta directa | **AUSENTE** — No existe: todo pasa por pedido | **COMPLETO** — demo: kind DISH / DIRECT | Mejora propia de Monguí | MANTENER Monguí | **COMPLETO** — Sin cambios |
| D10 | Menú y productos | Datos de compra (costo, presentación, proveedor, unidad) en el producto | **COMPLETO** — ProductRequests; product-form.html | **COMPLETO** — demo: Editar datos de inventario (unidad, costo, presentación, proveedor, mínimo) | En Monguí se editan desde Inventario | REUTILIZAR | **COMPLETO** — Sin cambios |
| D11 | Menú y productos | Disponibilidad derivada del inventario | **COMPLETO** — inventory.availableByProduct (ProductService:81) | **COMPLETO** — demo: bebidas con control: agotado si stock = 0 | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| D12 | Menú y productos | Imagen / ícono del producto | **PARCIAL** — icon ≤16 caracteres | **COMPLETO** — demo: foto o inicial (thumb) | Monguí usa fotos | REUTILIZAR | **COMPLETO** — Sin cambios |
| D13 | Menú y productos | No se borran productos (solo se desactivan) | **COMPLETO** — No hay DELETE /products | **COMPLETO** — demo: solo toggleProductActive | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |

### E. Inventario

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| E1 | Inventario | Productos: tarjetas (registrados, disponibles, stock bajo, agotados) | **COMPLETO** — menu-page.html (inventoryMode); inventoryStats menu-page.ts:261 | **COMPLETO** — demo: invProducts() con 4 tarjetas | Misma fórmula | REUTILIZAR | **COMPLETO** — Sin cambios |
| E2 | Inventario | Tabla de productos (Producto, Categoría, Unidad, Existencia, Stock mínimo, Costo, Lugar de compra, Estado, Acciones) | **COMPLETO** — F/features/menu/menu-page.html (table) | **PARCIAL** — demo: lista de tarjetas con los mismos datos | Mismo contenido, otra forma; en escritorio La Cava usa tabla | ADAPTAR: tabla en escritorio, tarjetas en móvil · U1 | **COMPLETO** — Implementado en U1; cubierto por la autoprueba |
| E3 | Inventario | Búsqueda y filtros por categoría y estado | **COMPLETO** — menu-page.html | **COMPLETO** — demo: invProducts() (iq, icat, ist) | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| E4 | Inventario | Registrar entrada con motivo obligatorio | **COMPLETO** — InventoryService.receiveLot:88; lot-in-form.html | **COMPLETO** — demo: receiveStock() | Sin vencimiento ni temporada (E-NA) | REUTILIZAR | **COMPLETO** — Sin cambios |
| E5 | Inventario | Registrar salida con tipo de salida y observación; cantidad ≤ existencia | **COMPLETO** — registerOutput:339; lot-out-form.html | **COMPLETO** — demo: registerOutput() | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| E6 | Inventario | Ajuste por conteo físico con motivo | **COMPLETO** — adjustCount:257; inventory-adjustment-form.html | **COMPLETO** — demo: adjustCount() | Sin lote del sobrante | REUTILIZAR | **COMPLETO** — Sin cambios |
| E7 | Inventario | Tipos de salida administrables | **COMPLETO** — OutputTypeController; output-type-dialog.ts | **COMPLETO** — demo: outTypesModal(), add/rename/toggle/deleteOutputType | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| E8 | Inventario | Historial de movimientos: filtros, anterior/nueva, usuario, origen | **COMPLETO** — movement-history.html; StockMovement | **COMPLETO** — demo: invMoves(), filteredMoves() | La referencia es "Mesa N", no "Pedido #N" | ADAPTAR: "Mesa N · Comanda M" como referencia · U1 | **COMPLETO** — Implementado en U1; cubierto por la autoprueba |
| E9 | Inventario | Exportar movimientos CSV | **COMPLETO** — CsvExportService:102-110 | **COMPLETO** — demo: csvMovements() | Separador "," en Monguí vs ";" en La Cava (ver J8) | REUTILIZAR + ajuste de separador · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| E10 | Inventario | Pestaña Categorías con tarjetas y formulario | **COMPLETO** — inventory-page.html (tab categorías); category-dialog | **AUSENTE** — No existe | Sin pestaña ni administración | ADAPTAR (comparte con D1) · U1 | **COMPLETO** — Implementado en U1; cubierto por la autoprueba |
| E11 | Inventario | Botón "Retirar de la carta" en la fila del producto | **COMPLETO** — menu-page.html fila | **AUSENTE** — Solo en Menú | Falta el atajo en Inventario | ADAPTAR · U1 | **COMPLETO** — Implementado en U1; cubierto por la autoprueba |
| E12 | Inventario | Ver movimientos de un producto (detalle) | **COMPLETO** — lot-detail.html (lotes + movimientos recientes) | **PARCIAL** — demo: filtro de texto en Movimientos | Sin atajo por producto | ADAPTAR: "Ver movimientos" que abre el historial filtrado · U1 | **COMPLETO** — Implementado en U1; cubierto por la autoprueba |
| E13 | Inventario | Aviso de alcance: "controla productos y cantidades; no calcula recetas…" | **COMPLETO** — menu-page.html (pie) | **AUSENTE** — No existe | Deja explícita la regla RC-01 | ADAPTAR: pie con el aviso · U1 | **COMPLETO** — Implementado en U1; cubierto por la autoprueba |
| E14 | Inventario | Movimientos sin duplicación (venta, devolución) | **COMPLETO** — StockMovement en la misma transacción; consume() con bloqueo | **PARCIAL** — demo: una venta = un movimiento; idempotencia evita duplicar; sin prueba específica | Falta una prueba que lo demuestre | ADAPTAR: prueba de no duplicación · U7 | **COMPLETO** — Implementado en U7; cubierto por la autoprueba |
| E15 | Inventario | Devolución al cancelar una venta | **COMPLETO** — returnToLots:309 (ORDER_CANCEL_RETURN) | **PARCIAL** — demo: código listo, pero una bebida nace entregada y no se cancela | No hay forma de anular una venta de bebida | VALIDAR con el dueño (decisión 5 de docs12) | **PARCIAL** — Sin cambios |
| E16 | Inventario | Lotes con vencimiento y consumo FEFO; "Ver lotes" | **COMPLETO** — StockLot; consume():210; LotStatus | **NO APLICA** — — | El dueño decidió: basta la cantidad por producto | EXCLUIR (justificado, ver §4.2) | **NO APLICA** — Sin cambios |
| E17 | Inventario | Dar de baja vencidos | **COMPLETO** — writeOffExpired:373 | **NO APLICA** — — | Depende de vencimientos | EXCLUIR (justificado) | **NO APLICA** — Sin cambios |
| E18 | Inventario | Estados por vencer / vencido / fuera de temporada | **COMPLETO** — InventoryState; LotStatus | **NO APLICA** — — | Depende de vencimientos y temporadas | EXCLUIR (justificado) | **NO APLICA** — Sin cambios |
| E19 | Inventario | Costo de compra, lugar de compra y unidad de medida por producto | **COMPLETO** — V13; product-form.html | **COMPLETO** — demo: updateInventoryData() | Sin cálculo de costo por plato (no hay recetas) | REUTILIZAR | **COMPLETO** — Sin cambios |
| E20 | Inventario | Descuento por receta o ingrediente | **NO APLICA** — No existe en La Cava (docs09: fuera de alcance) | **NO APLICA** — — | Regla aprobada: sin recetas. **Cambia el 2026-12-04:** recetas en la Fase 4 o posterior | EXCLUIR en la Fase 3 (las recetas llegan después) | **NO APLICA** — Sin cambios |

### F. Medios de pago

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| F1 | Medios de pago | Medios disponibles: efectivo, Nequi, Daviplata, transferencia, tarjeta | **COMPLETO** — PaymentMethod.java:10-34 (CASH, NEQUI, DAVIPLATA, TRANSFER, CARD) | **COMPLETO** — demo: S.methods (5 medios) | Mismos cinco | REUTILIZAR | **COMPLETO** — Sin cambios |
| F2 | Medios de pago | Activar / desactivar medios desde la interfaz | **AUSENTE** — No existe (enum fijo) | **COMPLETO** — demo: toggleMethod(); el cajero solo ve los activos | Monguí es más completo | MANTENER Monguí | **COMPLETO** — Sin cambios |
| F3 | Medios de pago | Pago combinado con varios medios | **AUSENTE** — No: un solo medio por cobro (D14, D77) | **COMPLETO** — demo: addPayLine(), suma validada, BAD_METHOD | Distinto a La Cava; no es "división de cuentas" | VALIDAR con el dueño (se conserva) | **COMPLETO** — Sin cambios |
| F4 | Medios de pago | Referencia obligatoria (transferencia, Nequi, Daviplata) y código de aprobación (tarjeta) | **COMPLETO** — BillingService:272-289; PaymentMethod.requiresReference | **AUSENTE** — La línea de pago solo tiene medio y monto | Sin trazabilidad del pago digital | ADAPTAR: campo referencia obligatorio (≤40) · U3 | **COMPLETO** — Nequi y Daviplata exigen referencia: pendiente de aprobación (docs/14 §5) |
| F5 | Medios de pago | Efectivo recibido y vuelto | **COMPLETO** — BillingService:258-271; pay-dialog.ts:52,139 | **AUSENTE** — No existe | Sin cálculo de cambio | ADAPTAR: recibido y vuelto · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| F6 | Medios de pago | Conciliación por medio al cerrar caja (esperado vs reportado) | **COMPLETO** — CashService:495-511; V11/V15; bloquea cierre sin reportado | **AUSENTE** — No existe | Sin conciliación de pagos digitales | ADAPTAR: conciliación en cierre · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| F7 | Medios de pago | Facturas de un medio dentro del turno | **COMPLETO** — GET /cash/sessions/{id}/reconciliations/{method}/bills | **AUSENTE** — No existe | Sin detalle por medio | ADAPTAR: detalle por medio en el turno · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| F8 | Medios de pago | Totales por medio en informes | **COMPLETO** — MonthlyReportService:378-399 | **AUSENTE** — No existe (cifras fijas) | Sin resumen por medio | ADAPTAR: calculado de comprobantes · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| F9 | Medios de pago | Trazabilidad del pago en el comprobante | **COMPLETO** — bill-ticket.ts:17-52 | **PARCIAL** — demo: receiptModal(): medio y monto, sin referencia | Falta referencia/aprobación | ADAPTAR (con F4) · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |

### G. Caja

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| G1 | Caja | Apertura con base inicial | **COMPLETO** — CashService:126-143; base > 0 (D54) | **COMPLETO** — demo: openCash(); acepta 0 | Difiere el mínimo de la base (> 0 vs ≥ 0) | VALIDAR (se mantiene ≥ 0) | **COMPLETO** — Sin cambios |
| G2 | Caja | Un solo turno abierto | **COMPLETO** — uk_cash_session_open (V7:26); 409 ALREADY_OPEN | **COMPLETO** — demo: un único S.cash | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| G3 | Caja | Movimientos manuales de entrada/salida con concepto (1–120) | **COMPLETO** — CashService:156-173; salida ≤ esperado (D45) | **AUSENTE** — No existe (solo apertura y cobros en efectivo) | El cajero no puede registrar un gasto ni un ingreso | ADAPTAR: entradas y salidas con concepto · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| G4 | Caja | Cobro de cuenta con turno abierto | **COMPLETO** — BillingService:121-157 (409 sin turno) | **COMPLETO** — demo: payAccount() (CASH_CLOSED) | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| G5 | Caja | Comprobante de pago (numerado, imprimible, reimprimible) | **COMPLETO** — bill-ticket.ts; HtmlPrinter; numeración LC-año-nnnnn | **PARCIAL** — demo: receiptModal() numerado; sin imprimir | Falta imprimir y leyenda de documento no electrónico | ADAPTAR: imprimir comprobante · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| G6 | Caja | Cierre de caja (conteo vigente, reportado por medio) | **COMPLETO** — CashService:252-301; COUNT_STALE :328-362 | **AUSENTE** — No existe cierre; solo arqueo parcial | No se puede cerrar el turno | ADAPTAR: cierre de caja con conteo vigente · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| G7 | Caja | Cierre con cuentas abiertas: confirmación explícita | **COMPLETO** — OPEN_ACCOUNTS_CONFIRMATION_REQUIRED (D78) | **AUSENTE** — No existe | Podría cerrarse sin avisar de cuentas pendientes | ADAPTAR: confirmar cantidad y total · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| G8 | Caja | Quién opera la caja | **PARCIAL** — Solo ADMIN opera; CASHIER cobra y consulta (D52) | **COMPLETO** — demo: el cajero opera; el admin consulta (docs02 M9: CASHIER, ADMIN) | Reparto de permisos distinto | VALIDAR con el dueño | **COMPLETO** — Sin cambios |
| G9 | Caja | Efectivo esperado = base + efectivo + entradas − salidas | **COMPLETO** — CashService:376-381 | **PARCIAL** — demo: base + efectivo cobrado (sin entradas ni salidas) | Faltan entradas/salidas (G3) | ADAPTAR (con G3) · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |

### H. Arqueo e historial

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| H1 | Arqueo e historial | Conteo por denominación | **COMPLETO** — CashService:72-73 (100000…50) | **AUSENTE** — Solo un valor total contado | Sin desglose de billetes y monedas | ADAPTAR: denominaciones COP · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| H2 | Arqueo e historial | Esperado, contado, diferencia y resultado (Exacto/Faltante/Sobrante) | **COMPLETO** — CashService:473-478 | **PARCIAL** — demo: cashCount() con diferencia; sin etiqueta de resultado | Falta el resultado | ADAPTAR · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| H3 | Arqueo e historial | Observaciones del arqueo (≤500) | **COMPLETO** — CashService:231-237 (V16) | **AUSENTE** — No existe | Sin justificación de diferencias | ADAPTAR · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| H4 | Arqueo e historial | Historial de turnos con filtros y detalle | **COMPLETO** — GET /cash/sessions; cash-history.html | **AUSENTE** — Solo la lista de arqueos del turno actual | No se consultan cierres anteriores | ADAPTAR: Historial de caja (turnos y movimientos) · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| H5 | Arqueo e historial | Historial de movimientos de caja con filtros | **COMPLETO** — GET /cash/history | **PARCIAL** — demo: lista de movimientos del turno actual | Sin filtros ni turnos anteriores | ADAPTAR (con H4) · U3 | **COMPLETO** — Implementado en U3; cubierto por la autoprueba |
| H6 | Arqueo e historial | Exportación CSV de caja por turno | **COMPLETO** — CsvExportService:112-148 | **PARCIAL** — demo: csvCash() de movimientos | Falta una fila por turno con esperado/contado/diferencia | ADAPTAR · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| H7 | Arqueo e historial | XLSX de caja / impresión del arqueo | **AUSENTE** — No existe | **AUSENTE** — No existe | Ninguno lo tiene | NO AGREGAR en esta fase (VALIDAR) | **AUSENTE** — Sin cambios |

### I. Usuarios y permisos

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| I1 | Usuarios y permisos | Listar, crear, activar/desactivar | **COMPLETO** — B/users/api/UserController | **COMPLETO** — demo: addUser(), setUserActive() | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| I2 | Usuarios y permisos | Restablecer contraseña | **COMPLETO** — UserService.resetPassword (sin temporal ni forzar cambio) | **COMPLETO** — demo: resetPassword() con contraseña temporal y cambio obligatorio | Monguí es más completo | MANTENER Monguí | **COMPLETO** — Sin cambios |
| I3 | Usuarios y permisos | No desactivar al último administrador | **COMPLETO** — UserService:120 (409, FOR UPDATE) | **COMPLETO** — demo: LAST_ADMIN | Equivalentes | REUTILIZAR | **COMPLETO** — Sin cambios |
| I4 | Usuarios y permisos | Autodesactivación del administrador | **PARCIAL** — Permitida si queda otro admin (POR VALIDAR si es intencional) | **COMPLETO** — demo: prohibida (SELF) | Monguí es más estricto | MANTENER Monguí | **COMPLETO** — Sin cambios |
| I5 | Usuarios y permisos | Validación de usuario (3–30 [a-z0-9._-]), nombre ≤80, contraseña 8–72 | **COMPLETO** — UserService (reglas de creación) | **PARCIAL** — demo: usuario 3–20; sin validar largo del nombre | Rangos distintos | ADAPTAR: 3–30 y nombre ≤80 · U5 | **COMPLETO** — Implementado en U5; cubierto por la autoprueba |
| I6 | Usuarios y permisos | Editar nombre o rol / borrar usuario | **AUSENTE** — No existe (coherente con docs01 §9) | **AUSENTE** — No existe | Ninguno | NO AGREGAR | **AUSENTE** — Sin cambios |
| I7 | Usuarios y permisos | Cuatro roles independientes | **PARCIAL** — ADMIN, CASHIER, WAITER, KITCHEN (KITCHEN inactivo para altas, D64) | **COMPLETO** — demo: ADMIN, WAITER, KITCHEN, CASHIER activos | En Monguí los cuatro son activos | REUTILIZAR | **COMPLETO** — Sin cambios |
| I8 | Usuarios y permisos | Matriz de permisos por rol (rutas y endpoints) | **COMPLETO** — app.routes.ts:12-76; nav-items.ts; @PreAuthorize | **PARCIAL** — demo: navegación por rol; sin pantalla que muestre la matriz | El administrador no puede ver qué puede hacer cada rol | ADAPTAR: pantalla "Roles y permisos" de consulta · U5 | **COMPLETO** — Implementado en U5; cubierto por la autoprueba |
| I9 | Usuarios y permisos | Bloqueo de login (5 fallos, 15 min), JWT 10 h, usuario inactivo fuera | **COMPLETO** — LoginAttemptService; JwtProperties; ActiveUserAuthenticationConverter | **AUSENTE** — La demo cambia de perfil sin iniciar sesión | Es una regla de backend | NO APLICA en demo; queda en docs06 | **AUSENTE** — Sin cambios |

### J. Reportes

| ID | Módulo | Funcionalidad | La Cava | Monguí actual | Diferencia | Recomendación | Monguí después |
|---|---|---|---|---|---|---|---|
| J1 | Reportes | Informe de un período (mes o rango ≤366 días) | **COMPLETO** — ReportPeriod:279-304; reports-page.ts:266-285 | **PARCIAL** — demo: "Informes" con cifras fijas (28+…) y un gráfico de muestra | Las cifras no salen de los datos | ADAPTAR: informe real con mes o rango · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| J2 | Reportes | KPIs: Pedidos, Consumo, Recaudado, Saldo por cobrar | **COMPLETO** — MonthlyReportService:361-363 | **PARCIAL** — demo: "Ventas registradas", "Ticket promedio" (fijos en parte) | Faltan consumo y saldo; los demás son de muestra | ADAPTAR · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| J3 | Reportes | Productos más vendidos (top 10) | **COMPLETO** — MonthlyReportService (TOP_LIMIT) | **AUSENTE** — No existe | Sin ranking | ADAPTAR: calculado de comprobantes · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| J4 | Reportes | Medios de pago del período | **COMPLETO** — MonthlyReportService:378-399 | **AUSENTE** — No existe | Sin resumen por medio | ADAPTAR · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| J5 | Reportes | Detalle de cuentas del período con reimpresión | **COMPLETO** — ReportQueries:136-147; reprint-bill | **AUSENTE** — No existe | Sin detalle | ADAPTAR · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| J6 | Reportes | CSV de ventas con cajero, cliente, medio y referencia | **COMPLETO** — CsvExportService:80-88 | **PARCIAL** — demo: csvSales(): comprobante, fecha, mesa, mesero, total, medios | Faltan cajero y referencia | ADAPTAR · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| J7 | Reportes | CSV de inventario y de movimientos | **COMPLETO** — CsvExportService:90-110 | **COMPLETO** — demo: csvInventory(), csvMovements() | Sin columnas de vencimiento (E-NA) | REUTILIZAR | **COMPLETO** — Sin cambios |
| J8 | Reportes | Formato CSV: separador ";" + BOM UTF-8 | **COMPLETO** — shared/csv/CsvWriter (POR VALIDAR en código; docs03) | **PARCIAL** — demo: BOM sí, separador "," | Excel en español abre mejor con ";" | ADAPTAR: separador ";" · U4 | **COMPLETO** — Implementado en U4; cubierto por la autoprueba |
| J9 | Reportes | Informe en Excel (.xlsx) | **COMPLETO** — ExcelExportService (3 hojas) | **AUSENTE** — No existe | Requeriría una librería adicional en un solo archivo | VALIDAR: en demo se ofrece CSV; xlsx queda para la implementación | **AUSENTE** — Sin cambios |
| J10 | Reportes | Reportes para el cajero | **AUSENTE** — Todo /informes es solo ADMIN | **AUSENTE** — No existe | El cajero solo ve su caja | VALIDAR: propuesta de "Ventas del día" y "Arqueo" para el cajero · U4 | **PARCIAL** — El cajero ve Resumen (ventas del día, por cobrar) y Caja con arqueo; los informes por período siguen solo para el administrador (por validar) |
| J11 | Reportes | Ventas por mesero, por hora o comparativos | **AUSENTE** — No existe en La Cava | **AUSENTE** — No existe | Ninguno | NUEVO opcional; VALIDAR con el dueño | **AUSENTE** — Sin cambios |

## 4. Inventario en detalle (prioridad alta)

### 4.1 Qué hace el administrador en La Cava y qué hace en Monguí

| Operación del administrador | La Cava | Monguí tras el ajuste |
|---|---|---|
| Ver existencias con estado (agotado, bajo, disponible) | Sí | Sí |
| Registrar entrada (compra, donación…) | Sí, crea un lote | Sí, suma a la existencia |
| Registrar salida con tipo (merma, consumo interno…) | Sí, descuenta de lotes FEFO | Sí, descuenta de la existencia |
| Ajustar por conteo físico | Sí | Sí |
| Administrar tipos de salida | Sí | Sí |
| Historial de movimientos con filtros y exportación | Sí | Sí |
| Datos por producto: unidad, costo, lugar de compra, stock mínimo | Sí | Sí |
| Categorías (crear, editar, activar) | Sí | Sí (U1/U2) |
| Retirar producto de la carta desde Inventario | Sí | Sí (U1) |
| Ver movimientos de un producto | Sí | Sí (U1) |
| Lotes, vencimientos, baja de vencidos | Sí | **Excluido** (ver 4.2) |

### 4.2 Justificación de lo excluido: lotes, vencimientos y baja de vencidos

1. **Decisión del dueño.** Ante la pregunta explícita de si Monguí necesitaba vencimiento, la respuesta textual fue: "no, necesita de vencimiento, basta con la cantidad por producto" (sesión del 2026-12-02). Se interpretó como "no necesita vencimiento; basta con la cantidad por producto" y se implementó inventario por cantidad. Por la ambigüedad de la frase, se pide confirmación en `docs/14` §5.
2. **Consistencia con las reglas aprobadas.** El inventario de Monguí es por producto vendible y sin recetas (S6). Los lotes solo tienen sentido cuando hay ingredientes perecederos controlados; Monguí controla bebidas y productos empacados por unidad.
3. **Costo de agregarlo.** Lotes obligan a elegir lote al registrar salidas, a manejar consumo FEFO, a repartir devoluciones y a mostrar estados "por vencer"/"vencido" en Resumen e Inventario. Es mucha interfaz para un dato que el dueño dijo que no usa.
4. **Reversibilidad.** Si más adelante hace falta, el historial de movimientos ya guarda cada entrada con fecha y usuario; se puede añadir el lote como un campo de la entrada sin rehacer el modelo.
5. **Queda en la lista de aprobación** (ver `docs/14`) por si el dueño cambia de criterio: las funciones afectadas son E16, E17 y E18, y la alerta de vencimiento en Resumen (A8).

Sí se conservan, porque el dueño los necesita y no dependen de lotes: **costo de compra, lugar de compra (proveedor), unidad de medida, stock mínimo y movimientos con trazabilidad**.

### 4.3 Descuento por receta

> **Cambia el 2026-12-04:** el dueño decidió que los ingredientes se registran en el inventario y que las recetas se implementan en la Fase 4 o posterior (ver `docs/01` y `docs/19`). Lo que sigue describe el estado hasta esa fecha.

Ninguno de los dos sistemas descuenta por receta ni por ingrediente (E20). La Cava lo declara fuera de alcance en `D/09`; Monguí lo fija como regla aprobada. El aviso de alcance de La Cava ("controla productos y cantidades…") se replica en la pantalla de Inventario (E13).

## 5. Reglas aprobadas que se conservan

| Regla (S6) | Cómo se respeta |
|---|---|
| Servicio en mesas físicas | A9, B8, B9: no se recupera el modelo de plazoleta ni las cuentas de cliente |
| Una sola cocina | C14: un tablero único; no se crean cocinas por estación |
| ~~Inventario por producto vendible, sin recetas~~ (cambia el 2026-12-04: inventario maestro; recetas en la Fase 4 o posterior) | E20 y §4.3 |
| Estado individual por plato | C3: se mantiene `PENDING → IN_PREPARATION → READY → DELIVERED` por plato, aunque La Cava lo maneje por pedido |
| Observaciones por plato | C2: se mantienen y se agrega el límite de 140 caracteres de `docs/06` |
| Sin propina y sin división de cuentas | F3 se marca POR VALIDAR: el pago combinado (varios medios para una misma cuenta) no divide la cuenta ni el consumo, pero La Cava lo prohíbe y el dueño debe confirmarlo |
| Alerta inmediata al mesero en READY | C11: se conserva, con notificación sin duplicados |
| Cuatro roles independientes | I7: Administrador, Mesero, Preparación/Cocina y Cajero activos; La Cava tiene Cocina inactiva |

## 6. Qué se reutiliza, qué se adapta y qué es nuevo

- **Reutilizar tal cual (37):** A2, A3, A12, B1, B3, B4, B5, B6, B11, B14, C7, C8, C9, C10, C11, C14, C16, D5, D10, D11, D12, D13, E1, E3, E4, E5, E6, E7, E9, E19, F1, G2, G4, I1, I3, I7, J7
- **Mantener lo de Monguí (11):** A9, B8, B10, B12, B13, B15, C3, D9, F2, I2, I4
- **Adaptar desde La Cava (53):** A1, A4, A5, A6, A8, B2, B16, C1, C2, C4, C6, C12, C13, C15, D1, D2, D3, D4, D6, D7, E2, E8, E10, E11, E12, E13, E14, F4, F5, F6, F7, F8, F9, G3, G5, G6, G7, G9, H1, H2, H3, H4, H5, H6, I5, I8, J1, J2, J3, J4, J5, J6, J8
- **Nuevo, sin equivalente en La Cava (2):** A7, J11
- **Excluido o no se agrega, con justificación (10):** A11, B9, C5, E16, E17, E18, E20, H7, I6, I9
- **Decide el dueño (9):** A10, B7, D8, E15, F3, G1, G8, J9, J10

## 7. Protecciones contra regresiones (S9)

La demo no tiene servidor, así que estas protecciones se representan en el modelo y se prueban en la autoprueba (`?selftest=1`). El contrato real para el backend está en `docs/06`.

| Protección | Estado en la demo | Evidencia | Qué falta |
|---|---|---|---|
| Idempotencia al crear comandas | Sí | C7: `sentKeys`; reintento con la misma clave no duplica | Mantener la prueba |
| Protección de doble envío | Sí | C8: bandera `S.sending` | Mantener |
| Concurrencia cobro vs. pedidos nuevos | Sí | C9: `ACCOUNT_LOCKED` y `STALE_ACCOUNT` | Mantener |
| Versión de cuenta | Sí | C9: `version` de la cuenta; el cobro con versión vieja se rechaza | Mantener |
| Movimientos de inventario sin duplicación | Sí | E14: una venta crea un movimiento; la prueba «reintentar una comanda con la misma llave» verifica un solo movimiento y un solo descuento | Mantener |
| Notificaciones sin duplicados | Sí | C11: la reconexión no repite avisos ya recibidos; reenviar un aviso no crea otra notificación; repetir el cambio de estado o entregar dos veces se rechaza | Mantener |
| Historial y trazabilidad | Sí | Inventario con cadena continua de existencias; caja con turnos y movimientos; pagos con referencia; cancelaciones con motivo y responsable | Mantener |

## 8. Correcciones de precisión sobre la documentación de La Cava

El código de La Cava superó a su documentación en varios puntos. Esto importa porque Monguí no debe copiar un dato desactualizado:

- La base de caja se documenta como `>= 0` (`D/01:84`), pero el código exige `> 0` (D54).
- Los medios de pago se documentan como tres (`D/01:86`); el código tiene cinco.
- Las mesas y el QR figuran en el flujo documentado, pero desde D65 la interfaz está oculta y solo queda el backend.
- `docs/01 §10` dice que "nada se borra", pero las categorías sí se borran físicamente cuando no tienen productos.
- El mesero ve la cuenta completa vía API; el filtro por dueño solo existe en el frontend (B15). Es un riesgo de La Cava que Monguí no hereda (RP-01).

## 9. Funcionalidades de Monguí que no existen en La Cava

Se conservan por ser mejoras propias: estado por plato; versión de cuenta con `STALE_ACCOUNT`; solicitud de cierre y reapertura de cuenta; activar y desactivar medios de pago; pago combinado; reinicio de contraseña con cambio obligatorio; protección contra la autodesactivación del administrador; hoja QR con PIN visible; clasificación cocina o venta directa.

## 10. Pendientes de aprobación del dueño

Ver la relación completa en `docs/14-plan-paridad-funcional.md` §5.

