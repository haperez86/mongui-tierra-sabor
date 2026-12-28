# 25. Pruebas funcionales manuales (ronda 1)

Rama `feat/fase-7-paridad-admin`. Plan de ejecución manual desde el navegador contra una instalación real (backend + PostgreSQL + frontend). Complementa `docs/23-aceptacion-qa.md` §5 (guion piloto) y no lo reemplaza.

**Estado de este documento:** plan preparado. **Ninguna prueba se ha ejecutado**: todas las filas están en `PENDIENTE`. Una fila solo cambia de estado cuando alguien la ejecutó y dejó evidencia.

## 1. Reglas de la ronda

1. No se modifica código funcional; no hay commit, push, PR, merge ni despliegue.
2. Solo datos ficticios. Nada de datos reales de clientes.
3. No se usa la base que consume Playwright ni la PostgreSQL del puerto 5432 sin autorización expresa; se necesita una base de **pruebas desechable** propia de esta ronda.
4. No se levantan servicios sin avisar. No se inventan credenciales: las credenciales las entrega quien administra el entorno y **no se escriben en este documento**.
5. Un defecto se documenta (evidencia + pasos) y no se corrige en esta ronda.
6. Estados válidos: `PENDIENTE`, `APROBADO`, `FALLIDO`, `BLOQUEADO`. `APROBADO` exige haber ejecutado el paso y observado el resultado.

## 2. Funcionalidades identificadas (fuente: código de la rama)

### 2.1 Roles y pantalla de aterrizaje

| Rol | Enum | Rutas Angular permitidas (`app.routes.ts`) |
|---|---|---|
| Administrador | `ADMIN` | `/dashboard`, `/menu`, `/mesas`, `/mesas/hoja-qr`, `/cuentas`(+`/:id`, solo supervisión), `/pedidos`, `/caja`, `/arqueo`, `/arqueo/historial`, `/cocina`, `/informes`, `/inventario`, `/proveedores`, `/compras`(+`/nueva`, `/:id`), `/costos`, `/configuracion`, `/usuarios` |
| Cajero | `CASHIER` | `/cobros`, `/mesas` |
| Mesero | `WAITER` | `/mesas`, `/cuentas`(+`/:id`), `/listos` |
| Cocina (Preparación) | `KITCHEN` | `/cocina` |

Pública: `/login`. Toda ruta sin rol permitido redirige al inicio del rol (`roleGuard`). **La guarda de Angular no es seguridad**; la prueba de seguridad real es la respuesta HTTP del backend (`SecurityConfig` + `@PreAuthorize`).

### 2.2 Estados

- Cuenta (`AccountStatus`): `OPEN` → `PAYMENT_REQUESTED` → `CLOSED` (el mesero puede reabrir `PAYMENT_REQUESTED` → `OPEN`).
- Plato (`ItemStatus`): `PENDING` → `IN_PREPARATION` → `READY` → `DELIVERED`; `CANCELLED` desde `PENDING`/`IN_PREPARATION`/`READY`. Bebida de venta directa nace lista y la entrega el mesero.
- Caja (`CashSessionStatus`): `OPEN` / `CLOSED`; resultado de arqueo (`CashResult`): `EXACT`, `SHORTAGE`, `SURPLUS`. Movimientos de caja: `IN` / `OUT`.
- Compra (`PurchaseStatus`): `DRAFT`, `RECEIVED`, `CANCELLED`.
- Movimiento de inventario (`MovementType`): `ENTRY`, `EXIT`, `ADJUSTMENT`, `SALE`, `SALE_REVERSAL`.
- Medios de pago: efectivo, Nequi, Daviplata, transferencia (referencia obligatoria en los tres últimos; efectivo admite "recibido" y calcula cambio).

### 2.3 Permisos esperados por API (`SecurityConfig`)

| Recurso | ADMIN | CASHIER | WAITER | KITCHEN |
|---|---|---|---|---|
| `GET categories/products`, `menu/availability`, `restaurant-profile/identity` | sí | sí | sí | sí |
| Escribir categorías/productos, `users`, `tables` (escritura), `restaurant-profile`, `inventory/**`, `suppliers`, `purchases`, `costing`, `reports`, `orders`, `cash-sessions/**` | sí | 403 | 403 | 403 |
| `GET tables`, `GET accounts` | sí | sí | sí | 403 |
| `POST accounts`, `request-close`, `reopen`, `commands`, `tables/resolve` | 403 | 403 | sí | 403 |
| `POST accounts/*/payment`, `GET accounts/*/payment`, `cashier/**` | 403 | sí | 403 | 403 |
| `GET payment-methods` | sí | sí | 403 | 403 |
| `PATCH items/*/status` | 403 | 403 | sí | sí |
| `POST items/*/cancel` | sí | 403 | sí (con reglas) | 403 |
| `GET kitchen/board` | sí | 403 | 403 | sí |
| `notifications`, `waiter/ready-items` | 403 | 403 | sí | 403 |

Sin token: `401`. Rol no permitido: `403`. Códigos de negocio esperados: `TABLE_OCCUPIED` 409, `REQUIRES_APPROVAL` 409, `NOT_RESPONSIBLE` 403, `STALE_STATE` 409, `STALE_ACCOUNT` 409, `UNDELIVERED_ITEMS`, `CLOSE_NOT_REQUESTED`, `CASH_CLOSED` 403 (docs/04), `CASH_CLOSE_REQUIRED` 409, `CASH_ALREADY_OPEN` 409, `COUNT_REQUIRED` 409, `COUNT_STALE` 409, `ALREADY_RECEIVED` 409. El código HTTP de "stock insuficiente" (mensaje "No hay inventario suficiente") **POR VERIFICAR** en la ejecución.

### 2.4 Divergencias entre el pedido de la ronda y el código (a confirmar antes de ejecutar)

| # | El pedido dice | El código/documentación dice | Cómo se trata |
|---|---|---|---|
| D-1 | "Login de caja → apertura de turno con base" | **Solo ADMIN abre caja**; el cajero cobra pero recibe 403 en `cash-sessions/**` (`docs/04` §5, `docs/23` §2) | La apertura se prueba con ADMIN; la prueba con CASHIER verifica que sea **rechazada** |
| D-2 | "Cierre de caja" por caja | Arqueo y cierre son **solo ADMIN** (`/arqueo`) | Cierre con ADMIN; CASHIER debe recibir 403 |
| D-3 | "Consulta de reportes" | `/informes` es solo ADMIN | Con ADMIN |
| D-4 | "Cocina no puede registrar pagos" | Correcto: pago es solo CASHIER (también el ADMIN recibe 403) | Se prueba con los 4 roles |
| D-5 | "Cancelación autorizada" | Mesero cancela solo `PENDING` con cuenta `OPEN`; después `409 REQUIRES_APPROVAL`; ADMIN cancela directo | Ver IN-07..IN-10 |
| D-6 | "Impresión térmica 80 mm" y "lectura QR por cámara" | Recibo 80 mm y hoja QR usan `window.print()`; cámara/HTTPS **POR VERIFICAR** (`docs/22` §7) | Requiere impresora/PDF y dispositivo físico |

## 3. Entorno requerido y estado verificado

Verificado en esta preparación (solo lectura, sin conectarse a ninguna base):

| Componente | Estado observado | Nota |
|---|---|---|
| PostgreSQL `:5432` | En escucha (proceso ajeno a esta ronda) | **No se conectó ni se tocó** |
| Backend `:8082` | **No está levantado** | Puerto por defecto (`application.yml`); en `prod` solo escucha en 127.0.0.1 |
| Frontend `ng serve :4200` | **No está levantado** | `proxy.conf.json` apunta a `http://localhost:8082` |
| Playwright `:4202` | No está levantado en este momento | Usa **API simulada** (`e2e/fixtures.ts`), no backend real; no sirve para estas pruebas |
| Usuarios de prueba | **No verificados** | El repo no trae usuarios de demo; solo `FirstAdminInitializer` crea un admin si la base está vacía (variables `ADMIN_*`, perfil `prod`) |
| Datos de prueba | `backend/seed/demo-menu.sql` (carta demo, sin inventario ni recetas) | Es solo carta; no crea stock, recetas, mesas ni usuarios |

Lo que se necesita (a autorizar antes de empezar):

1. Una base PostgreSQL **desechable** exclusiva de esta ronda (no la de Playwright, no producción).
2. Backend levantado contra esa base (puerto 8082) y `ng serve` en 4200 con el proxy.
3. Usuarios ficticios: 1 ADMIN, 1 CASHIER, 2 WAITER (A y B), 1 KITCHEN y 1 usuario adicional que se desactivará. Credenciales entregadas por el responsable del entorno, fuera de este documento.
4. Datos: 1 mesa activa (con PIN/QR), carta (puede usar `demo-menu.sql`), 3 artículos de inventario (modo artículo, modo receta, no controlado) con existencias conocidas, 1 insumo no vendible, 1 proveedor, perfil del restaurante.
5. Dos navegadores/perfiles (o ventanas privadas) para probar SSE entre mesero y cocina; un teléfono para QR/responsive; impresora o "Guardar como PDF" para impresión.

## 4. Registro de datos iniciales (completar antes de la prueba 1)

| Dato | Valor anotado | Hora / quién |
|---|---|---|
| Base de datos usada (nombre, sin credenciales) | | |
| Existencias iniciales: artículo directo / receta / no controlado | | |
| Base de efectivo a usar en la apertura | | |
| Mesa de prueba (número) | | |

## 5. Matriz de pruebas

Convención de la columna *Evidencia*: ruta de captura, `docs/evidencia-ronda1/<ID>.png` (carpeta a crear al ejecutar) o referencia de respuesta HTTP (método, URL, código).

### 5.1 Fase B — Flujo principal del restaurante (orden de ejecución)

| ID | Módulo | Rol | Precondiciones | Pasos | Resultado esperado | Resultado observado | Estado | Evidencia |
|---|---|---|---|---|---|---|---|---|
| FP-01 | Auth | ADMIN | Backend y frontend arriba; usuario ADMIN | Abrir `/login`; ingresar usuario y clave de ADMIN | Entra y aterriza en `/dashboard`; menú de administración | | PENDIENTE | |
| FP-02 | Auth | CASHIER | Usuario CASHIER | Cerrar sesión; entrar como CASHIER | Aterriza en `/cobros`; menú sin opciones de administración | | PENDIENTE | |
| FP-03 | Caja | CASHIER | Sin caja abierta | Con CASHIER, intentar abrir caja (UI) y `POST /api/v1/cash-sessions` | **No hay opción de abrir caja** en la UI; la API devuelve 403 (ver D-1) | | PENDIENTE | |
| FP-04 | Caja | ADMIN | Sin caja abierta | Entrar a `/caja`; abrir con base de efectivo (ej. 50.000) | Turno abierto, muestra quién lo abrió, hora y base | | PENDIENTE | |
| FP-05 | Auth | WAITER | Usuario WAITER A | Entrar como mesero A | Aterriza en `/mesas` o `/cuentas` | | PENDIENTE | |
| FP-06 | Mesas | WAITER | Mesa libre con PIN/QR | Seleccionar mesa libre desde la lista (y luego por número+PIN) | Se identifica la mesa; PIN errado no revela qué parte falló | | PENDIENTE | |
| FP-07 | Cuentas | WAITER | FP-06 | Abrir cuenta en la mesa | Cuenta `OPEN` a nombre del mesero A; mesa ocupada | | PENDIENTE | |
| FP-08 | Cuentas | WAITER | Cuenta abierta | Agregar 2 platos (modo artículo y modo receta) con una observación; sumar una bebida directa | Carrito con cantidades, nota y total correctos | | PENDIENTE | |
| FP-09 | Comandas | WAITER | FP-08; anotar existencias (sección 4) | Enviar la comanda | Comanda creada, platos `PENDING`; sin duplicados | | PENDIENTE | |
| FP-10 | Cocina | KITCHEN | FP-09; segunda sesión de navegador | Entrar como KITCHEN, abrir `/cocina` | La comanda aparece **sin precios**, con mesa, platos y observación resaltada, en pocos segundos y sin recargar | | PENDIENTE | |
| FP-11 | Cocina | KITCHEN | FP-10 | "Iniciar" un plato; luego "Listo" | `IN_PREPARATION` y después `READY`; doble clic = una sola petición | | PENDIENTE | |
| FP-12 | Notificaciones | WAITER | FP-11 | Con el mesero A observar; con el mesero B observar | A recibe "¡Pedido listo!" y el plato en `/listos`; B no recibe nada | | PENDIENTE | |
| FP-13 | Entrega | WAITER | FP-12 | Mesero A marca el plato `DELIVERED`; mesero B intenta entregar | A: entregado, desaparece la alerta; B: rechazado (`NOT_RESPONSIBLE`) | | PENDIENTE | |
| FP-14 | Cuentas | WAITER | Todos los platos entregados | Solicitar cierre | Cuenta `PAYMENT_REQUESTED`; no admite más comandas | | PENDIENTE | |
| FP-15 | Pagos | CASHIER | FP-04 y FP-14 | En `/cobros`, abrir la cuenta; registrar pago en efectivo con monto recibido mayor al total | Muestra el cambio; cuenta `CLOSED`; mesa libre | | PENDIENTE | |
| FP-16 | Pagos | CASHIER | FP-15 | Abrir e imprimir el recibo (vista previa/PDF) | Ticket 80 mm con nombre, dirección y teléfono del perfil, líneas, total, cambio | | PENDIENTE | |
| FP-17 | Caja | ADMIN | FP-15 | `/arqueo`: revisar "esperado", contar por denominación, cerrar | Esperado = base + cobros efectivo + ingresos − egresos; cierre registra diferencia | | PENDIENTE | |
| FP-18 | Informes | ADMIN | Ventas del día | `/informes` (día y mes) y descarga CSV | Totales y desglose por medio = suma a mano de los recibos; CSV con tildes correctas | | PENDIENTE | |
| FP-19 | Inventario | ADMIN | FP-09 | `/inventario`: existencias e historial de los 3 artículos | Bajó lo exacto por venta/receta; un movimiento `SALE` por plato con usuario y hora; el no controlado no cambia | | PENDIENTE | |

### 5.2 Fase C — Permisos (se verifica en backend con la respuesta HTTP, no solo en la UI)

Método: con la sesión del rol, pegar la ruta Angular (debe redirigir) **y** llamar la API (consola del navegador o herramienta HTTP con el token de esa sesión). Un 200 inesperado es defecto aunque el botón esté oculto.

| ID | Módulo | Rol | Precondiciones | Pasos | Resultado esperado | Resultado observado | Estado | Evidencia |
|---|---|---|---|---|---|---|---|---|
| PE-01 | Rutas UI | WAITER | Sesión mesero | Pegar `/inventario`, `/informes`, `/costos`, `/compras`, `/caja`, `/usuarios`, `/menu` | Redirige al inicio del rol en cada una | | PENDIENTE | |
| PE-02 | API admin | WAITER | Sesión mesero | `GET /inventory/items`, `GET /reports/...`, `POST /users`, `POST /products`, `GET /cash-sessions/current` | 403 en todas | | PENDIENTE | |
| PE-03 | API pago | WAITER | Cuenta por cobrar | `POST /accounts/{id}/payment` | 403 | | PENDIENTE | |
| PE-04 | API pago | KITCHEN | Cuenta por cobrar | `POST /accounts/{id}/payment`, `GET /payment-methods`, `GET /accounts` | 403 en las tres | | PENDIENTE | |
| PE-05 | API cocina | KITCHEN | Sesión cocina | `POST /accounts`, `POST /items/{id}/cancel`, `PATCH item -> DELIVERED` | 403 / rechazado; no retrocede estados | | PENDIENTE | |
| PE-06 | API caja | CASHIER | Sesión cajero | `POST /cash-sessions`, `POST /cash-sessions/current/close`, `GET /cash-sessions/current` | 403 en todas | | PENDIENTE | |
| PE-07 | API admin | CASHIER | Sesión cajero | `GET /inventory/**`, `GET /reports/**`, `/suppliers`, `/purchases`, `/costing`, `/users` | 403 en todas | | PENDIENTE | |
| PE-08 | UI admin | CASHIER | Sesión cajero | Pegar `/caja`, `/arqueo`, `/inventario`, `/informes`, `/usuarios`, `/configuracion` | Redirige; sin enlaces visibles | | PENDIENTE | |
| PE-09 | API operación | ADMIN | Sesión admin | `POST /accounts`, `POST /accounts/{id}/payment`, `POST /accounts/{id}/commands` | 403 (el admin solo supervisa) | | PENDIENTE | |
| PE-10 | Usuarios | ADMIN | Usuario extra creado | `/usuarios`: desactivar al usuario extra | Queda inactivo | | PENDIENTE | |
| PE-11 | Usuario inactivo | (inactivo) | PE-10 | Intentar iniciar sesión; y, con un token emitido antes de desactivar, llamar una API | Login rechazado con mensaje genérico; token previo sin acceso (el rol/estado se lee de la BD) | | PENDIENTE | |
| PE-12 | Sin sesión | — | Sin token | `GET /accounts`, `GET /products`, `GET /stream` | 401 | | PENDIENTE | |
| PE-13 | Propiedad | WAITER B | Cuenta del mesero A | Mesero B: agregar comanda/solicitar cierre/entregar en cuenta de A | Rechazado (no responsable); B no ve precios de cuentas ajenas | | PENDIENTE | |
| PE-14 | Recibo | CASHIER 2 | Recibo de otro cajero | Abrir `GET /accounts/{id}/payment` de otro cajero | 404 | | PENDIENTE | |
| PE-15 | Login | — | Usuario válido | 1 intento con clave incorrecta; luego 5 seguidos y uno correcto | Mensaje "Usuario o contraseña incorrectos" sin revelar si existe; tras 5 fallos bloqueo temporal incluso con clave correcta (anotar duración) | | PENDIENTE | |
| PE-16 | Sesión | cualquiera | Sesión iniciada | Cerrar sesión y pulsar Atrás | Pide iniciar sesión | | PENDIENTE | |

### 5.3 Fase D — Inventario

| ID | Módulo | Rol | Precondiciones | Pasos | Resultado esperado | Resultado observado | Estado | Evidencia |
|---|---|---|---|---|---|---|---|---|
| IN-01 | Producto con stock | WAITER/ADMIN | Producto con control de stock; existencia conocida | Vender y enviar una unidad | Existencia baja exactamente en la cantidad por venta | | PENDIENTE | |
| IN-02 | Producto sin stock | WAITER | Producto sin control | Vender y enviar | Se vende; no se crea movimiento; existencias intactas | | PENDIENTE | |
| IN-03 | Insumo no vendible | ADMIN/WAITER | Artículo tipo insumo sin producto vinculado | Buscarlo en la carta del mesero | No aparece como vendible; solo se mueve por inventario/compras | | PENDIENTE | |
| IN-04 | Descuento al confirmar | WAITER | Receta de 2+ insumos | Enviar plato por receta | Cada insumo baja `cantidad × receta`; un movimiento `SALE` por insumo/plato con usuario y hora; saldo del historial = saldo actual | | PENDIENTE | |
| IN-05 | Stock insuficiente | WAITER | Artículo con existencia menor a la demanda | Enviar comanda que excede el stock | Rechazo claro ("No hay inventario suficiente"); la comanda no se crea; sin movimientos; anotar código HTTP | | PENDIENTE | |
| IN-06 | Existencia exacta | WAITER | Existencia = demanda | Enviar | Permitido; el saldo queda en 0; nunca negativo | | PENDIENTE | |
| IN-07 | Cancelación pendiente | WAITER | Plato `PENDING`, cuenta `OPEN` | Mesero responsable cancela | `CANCELLED`; existencias vuelven; movimiento `SALE_REVERSAL`; saldo = inicial | | PENDIENTE | |
| IN-08 | Cancelación con aprobación | WAITER | Plato `IN_PREPARATION` | Mesero intenta cancelar | `409 REQUIRES_APPROVAL`; sin cambios | | PENDIENTE | |
| IN-09 | Cancelación admin | ADMIN | Un plato `IN_PREPARATION` y uno `READY` | Admin cancela ambos | Cancelan directo y **no reponen** (política D2); sin `SALE_REVERSAL` | | PENDIENTE | |
| IN-10 | Bebida directa lista | ADMIN | Bebida directa en `READY`, no entregada | Admin cancela | Repone unidades (`SALE_REVERSAL`); entregada ya no se cancela | | PENDIENTE | |
| IN-11 | Plato entregado | ADMIN | Plato `DELIVERED` | Intentar cancelar | No se puede | | PENDIENTE | |
| IN-12 | Doble cancelación | WAITER | Plato `PENDING` | Doble clic o dos pestañas | Se repone una sola vez | | PENDIENTE | |
| IN-13 | Sin duplicados | WAITER | Mala red | Cortar red al enviar; restablecer y reintentar | Una sola comanda y un solo descuento (misma `Idempotency-Key`) | | PENDIENTE | |
| IN-14 | Concurrencia | 2 WAITER | Existencia baja | Dos teléfonos envían a la vez el mismo artículo | Nunca saldo negativo; una se rechaza | | PENDIENTE | |
| IN-15 | Consistencia | ADMIN | Tras IN-01..IN-14 | Para cada artículo: existencia inicial + entradas − salidas ± reversiones vs. existencia actual | Coinciden; historial sin huecos ni duplicados | | PENDIENTE | |
| IN-16 | Recepción de compra | ADMIN | Proveedor activo | Crear compra de 2 líneas; recibir; recibir de nuevo desde pestaña vieja | Borrador no mueve stock; recepción suma en unidad base; segunda recepción `409 ALREADY_RECEIVED` sin segunda entrada | | PENDIENTE | |

### 5.4 Fase E — Caja y pagos

| ID | Módulo | Rol | Precondiciones | Pasos | Resultado esperado | Resultado observado | Estado | Evidencia |
|---|---|---|---|---|---|---|---|---|
| CJ-01 | Pago sin caja | CASHIER | Caja cerrada; cuenta por cobrar | Intentar cobrar | `CASH_CLOSED`; aviso de que el admin debe abrir caja; cuenta intacta | | PENDIENTE | |
| CJ-02 | Apertura | ADMIN | Sin caja abierta | Abrir con base 50.000 | Turno abierto con usuario y hora | | PENDIENTE | |
| CJ-03 | Segunda caja | ADMIN | Caja abierta | Intentar abrir otra | Rechazo `CASH_ALREADY_OPEN` | | PENDIENTE | |
| CJ-04 | Base 0 | ADMIN | Entorno de prueba, sin caja | Abrir con base 0 | Advertencia pero permitido | | PENDIENTE | |
| CJ-05 | Pago efectivo | CASHIER | Cuenta por cobrar, caja abierta | Cobrar en efectivo exacto | Cuenta `CLOSED`; recibo generado | | PENDIENTE | |
| CJ-06 | Cambio | CASHIER | Idem | Efectivo recibido > total | Muestra y guarda el cambio correcto; recibido < total se rechaza | | PENDIENTE | |
| CJ-07 | Pago mixto | CASHIER | Idem | Efectivo + Nequi | Suma = total; se cierra; recibo con una línea por medio | | PENDIENTE | |
| CJ-08 | Referencia | CASHIER | Idem | Nequi/Daviplata/transferencia sin referencia | Rechazado; con referencia, aceptado | | PENDIENTE | |
| CJ-09 | Suma distinta | CASHIER | Idem | Σ pagos ≠ total; dos líneas de efectivo; referencia repetida en el mismo medio | Rechazado con mensaje comprensible | | PENDIENTE | |
| CJ-10 | Plato sin entregar | CASHIER | Cuenta con plato sin entregar | Cobrar | Advertencia/`UNDELIVERED_ITEMS`; requiere confirmación explícita según diseño | | PENDIENTE | |
| CJ-11 | Cuenta cambió | CASHIER | Dos pestañas, cuenta modificada en una | Cobrar desde la vieja | `409 STALE_ACCOUNT`; recargar detalle | | PENDIENTE | |
| CJ-12 | Reintento de pago | CASHIER | Cuenta ya cobrada | Reenviar el cobro (doble clic / reintento) | Un solo pago; el segundo es rechazado o idempotente, sin doble cobro | | PENDIENTE | |
| CJ-13 | Ingreso/egreso | ADMIN | Caja abierta | Registrar un ingreso y un egreso con concepto; egreso mayor al esperado | Se registran; el egreso excesivo se rechaza | | PENDIENTE | |
| CJ-14 | Esperado | ADMIN | Cobros en efectivo hechos | Calcular a mano base + cobros efectivo + ingresos − egresos | Igual al "esperado" de la pantalla | | PENDIENTE | |
| CJ-15 | Cierre sin conteo | ADMIN | Caja abierta | Cerrar sin contar | `COUNT_REQUIRED` | | PENDIENTE | |
| CJ-16 | Diferencia | ADMIN | Conteo con faltante | Contar por denominación, guardar | Diferencia = contado − esperado; resultado `SHORTAGE` | | PENDIENTE | |
| CJ-17 | Conteo desactualizado | ADMIN | Conteo guardado | Registrar movimiento nuevo y cerrar | `COUNT_STALE`; re-guardar y cerrar | | PENDIENTE | |
| CJ-18 | Cierre con diferencia | ADMIN | CJ-16 | Cerrar | Cierra, registra diferencia, no bloquea; aparece en historial | | PENDIENTE | |
| CJ-19 | Pago tras cierre | CASHIER | Caja cerrada | Intentar cobrar | Bloqueado (`CASH_CLOSED`) hasta nueva apertura | | PENDIENTE | |
| CJ-20 | Mi actividad | CASHIER | Cobros hechos | Abrir "Mi actividad" | Total, cantidad y desglose por medio = suma a mano (SQL sin prueba automática, brecha B2) | | PENDIENTE | |
| CJ-21 | Caja sin cerrar: cobro | CASHIER | Turno abierto en una jornada anterior (después de las 04:00 del día siguiente); cuenta por cobrar | Digitar las líneas de pago y cobrar | `409 CASH_CLOSE_REQUIRED`; aviso de pedir al administrador que cierre la caja y abra un nuevo turno, sin enlace a `/caja`; cuenta por cobrar y líneas intactas | | PENDIENTE | |
| CJ-22 | Caja sin cerrar: aviso | ADMIN | Turno de CJ-21 | Abrir Dashboard, Caja y Arqueo a 390 px y en escritorio | Aviso con la fecha de apertura y acceso al arqueo en las tres pantallas | | PENDIENTE | |
| CJ-23 | Caja sin cerrar: operación | ADMIN, WAITER, KITCHEN | Turno de CJ-21 | Abrir mesa, enviar comanda, despacharla, solicitar la cuenta, liberar otra mesa, registrar un movimiento | Todo permitido: solo se bloquea el cobro | | PENDIENTE | |
| CJ-24 | Caja sin cerrar: regularizar | ADMIN, CASHIER | CJ-21 con el cobro rechazado en pantalla | ADMIN: arqueo, cierre y apertura. CASHIER: reintentar sin volver a digitar | El cobro se registra una vez y queda en el turno nuevo; el aviso desaparece | | PENDIENTE | |
| CJ-25 | Cobro después de medianoche | CASHIER | Caja abierta el mismo día por la mañana | Cobrar entre las 00:00 y las 03:59, y de nuevo desde las 04:00 | Cobra antes del corte; desde las 04:00, `CASH_CLOSE_REQUIRED` | | PENDIENTE | |

### 5.5 Fase F — Experiencia

| ID | Módulo | Rol | Precondiciones | Pasos | Resultado esperado | Resultado observado | Estado | Evidencia |
|---|---|---|---|---|---|---|---|---|
| UX-01 | Navegación | todos | Sesión por rol | Recorrer el menú de cada rol | Solo opciones del rol; títulos de pestaña "… · Monguí"; sin enlaces rotos | | PENDIENTE | |
| UX-02 | Carga | todos | Red limitada (DevTools) | Abrir listados lentos | Indicador de carga; sin pantalla en blanco ni doble envío | | PENDIENTE | |
| UX-03 | Errores | todos | Backend caído / 403 / 409 | Provocar cada caso | Mensajes comprensibles en español, sin trazas técnicas; el carrito se conserva si falla el envío | | PENDIENTE | |
| UX-04 | Tiempo real | WAITER+KITCHEN | Dos sesiones | Crear comanda y cambiar estados | Se actualiza sin recargar; tras minutos y reconexión no se pierden eventos (`Last-Event-ID`) | | PENDIENTE | |
| UX-05 | Responsive móvil | WAITER | Viewport 360 y 390 | Flujo FP-06..FP-09 | Sin desbordes; botones táctiles utilizables | | PENDIENTE | |
| UX-06 | Responsive tablet/escritorio | ADMIN/CASHIER | 768 y 1280 | Dashboard, cobros, inventario | Diseño correcto; tablas legibles | | PENDIENTE | |
| UX-07 | Impresión comanda | KITCHEN/WAITER | Comanda enviada | Imprimir ticket (vista previa/PDF) | Nombre del negocio, mesa, platos y observaciones; **sin dinero** | | PENDIENTE | |
| UX-08 | Impresión 80 mm | CASHIER | Cuenta cobrada | Imprimir recibo con papel 80 mm | Ancho correcto, sin cortes; datos del perfil | | PENDIENTE | |
| UX-09 | Hoja QR | ADMIN | Mesas con QR | `/mesas/hoja-qr`; imprimir A4 | Un QR por mesa legible, con número | | PENDIENTE | |
| UX-10 | Lectura QR | WAITER | Hoja impresa, teléfono con cámara | Escanear desde la app | Identifica la mesa (`MONGUI:MESA:<n>:<token>`); QR regenerado invalida el anterior. HTTPS requerido **POR VERIFICAR** | | PENDIENTE | |

## 6. Orden de ejecución propuesto

1. Completar la sección 4 (datos iniciales).
2. **Primera prueba: FP-04 (apertura de caja con ADMIN)**, precedida por FP-01 y, por la divergencia D-1, FP-02/FP-03.
3. Continuar FP-05 → FP-19 en orden, un paso por vez, con evidencia en cada fila.
4. Fases C, D y E después del flujo principal (reutilizan sus datos); Fase F al final.

Cualquier `FALLIDO` se registra en la sección 7 con pasos, resultado observado, evidencia y gravedad; no se corrige.

## 7. Registro de defectos

| ID | Prueba | Descripción | Evidencia | Gravedad | Estado |
|---|---|---|---|---|---|
| — | — | Sin defectos registrados (no se ha ejecutado ninguna prueba) | — | — | — |

## 8. Riesgos y bloqueos conocidos al preparar

- **Backend y frontend no están levantados** y no hay base de pruebas asignada: nada es ejecutable aún (BLOQUEADO por entorno).
- **No hay credenciales de prueba conocidas** ni usuarios sembrados en el repo. No se inventan.
- Playwright usa API simulada: sus resultados **no** sustituyen estas pruebas (brecha B6, `docs/23`).
- SQL de Costos, Informes y Mi actividad sin prueba automática (B2): FP-18, CJ-20 y las pruebas de Costos son la única verificación.
- Impresión física, cámara y HTTPS: dependen de hardware/entorno; pueden quedar `BLOQUEADO`.
- El árbol de trabajo tiene cambios sin confirmar (inventario `V17`, `SaleStockService`, `ItemCancelStockIntegrationTest`): verificar qué versión del backend se levanta antes de comparar con `docs/23`.
