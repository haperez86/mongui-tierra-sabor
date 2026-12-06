# 18 · Fase 2: Menú y Mesas (contrato y comportamiento)

Contrato implementado en la Fase 2. Donde difiere de `docs/06`, manda este documento: `docs/06` no define el menú, el PIN ni el pase de mesa. Errores en `ProblemDetail` con la propiedad `code`.

## Menú

| Endpoint | Perfiles | Notas |
|---|---|---|
| `GET /api/v1/categories` | ADMIN, CASHIER, WAITER, KITCHEN | Los no admin solo reciben las activas. El admin puede filtrar con `?active=true\|false`. |
| `POST /categories`, `PATCH /categories/{id}` | ADMIN | `{name ≤40, description ≤120}`; nombre único sin distinguir mayúsculas (`409 DUPLICATE`). |
| `PATCH /categories/{id}/active` | ADMIN | `{active}`. |
| `POST /categories/{id}/move` | ADMIN | `{direction: UP\|DOWN}`; devuelve todas en el nuevo orden. |
| `DELETE /categories/{id}` | ADMIN | `409 IN_USE` si tiene productos. |
| `GET /api/v1/products` | ADMIN, CASHIER, WAITER, KITCHEN | Los no admin solo reciben productos activos de categorías activas. Admin: `?active=` y `?categoryId=`. |
| `POST /products`, `PATCH /products/{id}` | ADMIN | `{name ≤60, description ≤120, categoryId, price (entero COP 1..100000000), kind: DISH\|DIRECT}`; categoría activa (`422`); nombre único (`409 DUPLICATE`). |
| `PATCH /products/{id}/active` | ADMIN | Retirar de la carta o volver a ponerlo. Los productos no se borran. |

**Cocina sin precio.** `KITCHEN` recibe `KitchenProductResponse`, un tipo sin campo `price`: el precio no existe en la respuesta, no se oculta en el frontend. Sin temporadas. Desde la Fase 3 un producto puede vincularse a un artículo de inventario (`docs/19`); esa vinculación no aparece en ningún DTO de producto.

## Mesas

| Endpoint | Perfiles | Notas |
|---|---|---|
| `GET /api/v1/tables` | ADMIN, WAITER, CASHIER | Admin: todas. Mesero y cajero: solo activas. Nunca incluye QR ni PIN. |
| `POST /tables` | ADMIN | `{number 1..9999, capacity 1..99}`; `409 TABLE_NUMBER_TAKEN` si hay una activa con ese número. |
| `PATCH /tables/{id}` | ADMIN | `{capacity}`. El número no cambia. |
| `PATCH /tables/{id}/active` | ADMIN | `{active}`. Reactivar con el número tomado → `409 TABLE_NUMBER_TAKEN`. Cada cambio de estado invalida el QR anterior. |
| `GET /tables/{id}/qr` | ADMIN | `{qr, pin, pinLocked, pinLockedUntil, …}`. |
| `GET /tables/qr-sheet` | ADMIN | Lo mismo para todas las mesas activas, por número (hoja imprimible). |
| `POST /tables/{id}/qr/regenerate` | ADMIN | Ver abajo. |
| `POST /tables/{id}/pin/regenerate` | ADMIN | Ver abajo. |
| `POST /tables/resolve` | WAITER | `{qr}` **o** `{number, pin}` (exactamente una forma). Devuelve `{table, pass:{token, expiresAt}}`. |

`POST /tables/resolve` reemplaza a `GET /tables/by-qr/{token}` de `docs/06` para que el token no viaje en la URL (ni en los logs). El estado de mesa es `FREE` o `INACTIVE`; "ocupada" llega con las cuentas.

### QR y token
Contenido: `MONGUI:MESA:<número>:<token>`. El token son 128 bits: los primeros 16 bytes de `HMAC-SHA256(TABLE_SECRET, "mongui:qr:<mesaId>:<qrVersion>")` en base64url sin relleno (22 caracteres). **No se guarda**: se deriva, y por eso el admin puede volver a verlo e imprimirlo. `docs/03` y `docs/06` hablan de una URL `/m/<token>`: no se usa.

### Qué cambia cada acción

| Acción | QR | PIN | Bloqueo del PIN |
|---|---|---|---|
| Regenerar QR | **nuevo** (el anterior da `404 QR_INVALID`) | se mantiene | se libera |
| Regenerar PIN (acción separada) | se mantiene | **nuevo** | se libera |
| Desactivar o reactivar la mesa | **nuevo** | se mantiene | se mantiene |

Consecuencia: el QR impreso antes de una desactivación nunca vuelve a ser válido, ni siquiera tras reactivar la mesa. Un QR viejo de una mesa desactivada responde `QR_INVALID` (no `TABLE_INACTIVE`); `TABLE_INACTIVE` aparece con el token vigente o por número y PIN. Pedir el estado que la mesa ya tiene no cambia nada.

### PIN
- 4 dígitos (1000 a 9999): `1000 + (primeros 4 bytes de HMAC-SHA256(TABLE_SECRET, "mongui:pin:<mesaId>:<pinVersion>") mod 9000)`. Tampoco se guarda.
- Máximo 5 intentos fallidos seguidos y bloqueo de 15 minutos **por mesa**. El 5.º fallo ya responde `429 PIN_LOCKED`. Con la mesa bloqueada ni el PIN correcto pasa, y los intentos no extienden el bloqueo. Un acierto reinicia el contador.
- **Atómico:** el intento se decide con la fila de la mesa bloqueada (`SELECT … FOR UPDATE`), y el fallo se confirma aunque la respuesta sea un error. Prueba: 24 intentos fallidos simultáneos dan exactamente 4 `422 PIN_INVALID` y 20 `429 PIN_LOCKED`.
- **Sin enumeración:** un número inexistente y un PIN equivocado responden idéntico (`422 PIN_INVALID`, mismo título y detalle, sin contador de intentos). Una mesa desactivada responde `409 TABLE_INACTIVE` sin comparar el PIN.
- Limitación conocida: el contador no caduca por ventana; solo se reinicia con un acierto, un bloqueo o una regeneración. Un mesero con sesión puede bloquear una mesa a propósito (denegación de servicio acotada a ese perfil); el admin la libera regenerando el QR o el PIN.

### Pase de mesa
Constancia firmada de que un mesero identificó una mesa. **Todavía no lo consume ningún pedido.**

- **Formato:** `MP1.<mesaId>.<usuarioId>.<expira>.<firma>`; `expira` en segundos desde la época.
- **Firma:** `base64url(HMAC-SHA256(TABLE_SECRET, "mongui:pass:<mesaId>.<usuarioId>.<expira>"))`, sin relleno (43 caracteres).
- **Expiración:** 4 horas desde la emisión (`app.tables.pass-ttl`); a las 4 horas exactas ya está vencido.
- **Validación** (`TablePassService.verify(token, usuarioId)`), en este orden: formato, firma en tiempo constante y mesero (el pase es de quien lo obtuvo) → `422 PASS_INVALID`; vencimiento → `422 PASS_EXPIRED`; mesa desactivada → `409 TABLE_INACTIVE`. Regenerar el QR o el PIN no revoca un pase ya emitido; desactivar la mesa sí lo deja sin efecto mientras esté desactivada. Limitación conocida: el pase no lleva la versión del QR, así que si la mesa se reactiva dentro de las 4 horas el pase vuelve a validar. Si un futuro consumidor necesita revocarlo, debe ligarse a una versión de la mesa.

## `TABLE_SECRET`
Obligatorio, mínimo 32 caracteres, sin valor por defecto: sin él la aplicación no arranca (en `prod`, "Could not resolve placeholder 'TABLE_SECRET'"; en cualquier perfil, `TableProperties` lo rechaza). Genérelo aleatorio por entorno y no lo versione. Rotarlo invalida todos los QR, PIN y pases emitidos: hay que reimprimir la hoja de QR.

## Interfaz

| Ruta | Perfiles | Qué hace |
|---|---|---|
| `/menu` | los cuatro | Lee la carta. El administrador además gestiona productos y categorías (pestañas). Cocina no recibe el precio: no hay columna ni importe. |
| `/mesas` | ADMIN, WAITER, CASHIER | ADMIN: crear, capacidad, activar, QR y PIN. WAITER: identificar la mesa. CASHIER: solo lista las activas. |
| `/mesas/hoja-qr` | ADMIN | Hoja de QR imprimible. |

- **QR:** dependencia aprobada `qrcode-generator@2.0.4` (MIT, sin dependencias de runtime, con tipos). Se dibuja como un único `<path>` SVG en línea (nítido al imprimir, sin canvas). Impacto medido en `ng build`: un chunk diferido de unos 54 kB sin comprimir (~14 kB transferidos) que solo baja quien abre `/mesas`; el bundle inicial no lo incluye.
- **Identificación del mesero:** número y PIN (campo de contraseña, se vacía tras un fallo) o contenido del QR pegado o leído por un lector. No hay lectura con cámara: requeriría otra dependencia sin aprobar. El pase y la mesa se guardan solo en memoria (`TablesService.current`); recargar la página pide identificar de nuevo.
- **Regenerar** QR o PIN pide confirmación en el diálogo y dice qué cambia y qué no.
- **Hoja A4:** en pantalla, 1 columna en teléfono y 2 desde tablet; al imprimir, `@page A4` con márgenes de 10 mm, tarjetas de 89 mm en 2 columnas × 3 filas (6 mesas por hoja) y sin barra lateral ni cabecera (`@media print` global en `styles.scss`). Cada tarjeta lleva el PIN de respaldo: la hoja es sensible, imprímala y guárdela como un documento interno.
- **Pruebas:** `e2e/tables.spec.ts` y `e2e/menu.spec.ts` en 360, 390, 768 y 1280 px (sin desbordamiento horizontal, objetivos táctiles ≥44 px, capturas en `test-results/screens`). La hoja se prueba en vista móvil y con `emulateMedia('print')`, y se genera el PDF con Chromium para comprobar que 7 mesas ocupan 2 páginas A4. **No se probó con una impresora física**: antes de imprimir las hojas definitivas conviene una impresión de prueba y leer un QR con un teléfono.

## Estado y cierre

**Fase 2: cerrada en el código. Un pendiente abierto: la prueba física.**

| Qué | Estado |
|---|---|
| Menú (categorías y productos DISH o DIRECT, permisos por rol, cocina sin precio) | Hecho |
| Mesas (alta, capacidad, activar, QR, PIN con bloqueo atómico, regeneración, pase de mesa) | Hecho |
| Interfaz responsive (360, 390, 768 y 1280 px), navegación por permisos, hoja de QR A4 | Hecho |
| `./mvnw clean verify` contra `mongui_test` | 180 pruebas, 0 fallos, 0 omitidas |
| Vitest | 138 pruebas, 0 fallos |
| Playwright (4 viewports; incluye la hoja en móvil y con `emulateMedia('print')`) | 134 pasan, 2 omitidas por diseño |
| Verificación manual en la base de desarrollo con datos de ejemplo (35 comprobaciones de API por rol, QR, PIN y regeneración; hoja real renderizada en 360 y 1280 px; PDF de impresión de 2 páginas A4) | Hecho; los datos de ejemplo no se versionan |
| **Impresión en papel A4 y lectura del QR con un teléfono** | **PENDIENTE: sin evidencia registrada** |

### Prueba física de impresión y escaneo (pendiente)
Aún no se hizo. Cuando se haga, registrar aquí: fecha, impresora y navegador, tamaño de papel y escala usados, si cada tarjeta cabe (2 columnas × 3 filas, 6 por hoja), si el QR se lee con un teléfono y a qué distancia, y qué se corrigió si algo falló. Sin ese registro, la Fase 2 no se considera validada en papel; no se inventa el resultado.

### Fuera de alcance (a propósito)
Pedidos, cuentas, cocina operativa, inventario, cobros y pagos; lectura de QR con la cámara del navegador (requeriría otra dependencia sin aprobar); consumidores del pase de mesa.
