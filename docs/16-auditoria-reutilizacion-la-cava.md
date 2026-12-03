# 16 · Auditoría técnica de La Cava para reutilización

> Auditoría de solo lectura de el repositorio `la-cava-app` (backend, frontend, despliegue, repo) contrastada con `docs/13` y `docs/14`. No se copió ni modificó nada. No se leyeron `application-local.yml`, `.env` ni valores de `.mcp.json`.
> Fuentes: tres auditorías paralelas (backend, frontend, despliegue/repo). Las cifras de líneas y pruebas son las que reportaron; no se ejecutó ninguna prueba.

## 1. Veredicto

| Zona | Reutilización | Criterio |
|---|---|---|
| Infraestructura (auth, usuarios, seguridad, errores, idempotencia, CSV, SSE, QR/PIN/pase) | **Alta, ~55-60 % del backend** | Cambios ligeros (prefijo QR, roles) |
| Caja, arqueo, historial, informes | **Alta (~80 %)** | Cambiar roles, base 0, pago combinado |
| Frontend `core/`, `shared/`, tokens de estilo, caja, cobro, usuarios | **Alta** | Retematizar en un solo archivo (`_tokens.scss`) |
| Menú y categorías | Media | Quitar temporadas; añadir tipo DISH/DIRECT y fotos |
| Inventario | **Reescritura** | Los lotes son el núcleo del modelo (existencia = suma de lotes) |
| Pedidos y cocina | **Reescritura parcial** | La Cava es por pedido; Monguí es por plato |
| Mesas y cuentas | **Reescritura parcial** | La UI de La Cava gira en torno a cuentas de cliente (TAB) |
| Cobro | Media | Un solo medio por comprobante; Monguí permite pago combinado |
| Despliegue | Media | Plantillas parametrizables; guardas fijas a `lacava`/8081 |
| Migraciones V1-V16 | **No reutilizar tal cual** | Arrastran lotes, TAB y temporadas; usar baseline nuevo |

## 2. Backend

### 2.1 Módulos y acoplamientos

Paquete base `co.lacava.gestion`, Java 21, Spring Boot 4.1.3, ~12,5k líneas de código y ~14,4k de pruebas.

| Paquete | Líneas | Depende de | Veredicto |
|---|---|---|---|
| auth | 329 | users, shared | Reutilizar (bloqueo 5 intentos/15 min en memoria; rol leído de la base en cada petición) |
| users | 490 | shared | Reutilizar (`UserService`, `FirstAdminInitializer`); añadir regla "el admin no se autodesactiva" |
| menu | 1110 | inventory | Adaptar |
| inventory | 1983 | menu | Reescribir a existencia por cantidad |
| tables | 1006 | orders | Adaptar (quitar TAB, cambiar prefijo QR) |
| orders | 1578 | cash, inventory, menu, notifications, tables, users | Reescribir a nivel de plato |
| kitchen | 71 | orders | Reutilizar como esqueleto |
| notifications | 554 | orders, users | Reutilizar (SSE con ticket de un solo uso de 60 s, eventos tras commit, heartbeat 25 s) |
| cash | 2044 | users, shared (lee `bill` con SQL nativo) | Reutilizar con cambios de rol y pago |
| billing | 815 | cash, orders, tables, users | Adaptar (pago combinado) |
| reports | 1047 | billing, inventory, orders, tables | Reutilizar; 16 consultas SQL nativas (frágiles ante cambios de esquema) |
| shared | 1498 | casi todos (semillas y validador) | Reutilizar `error`, `security`, `idempotency`, `csv`; separar los seeders |

Acoplamientos que bloquean una extracción limpia:

- **menu ↔ inventory:** ciclo (`ProductService` llama a `InventoryService`; este usa `Product`).
- **orders ↔ tables:** ciclo. No existe entidad "cuenta": es el conjunto de pedidos abiertos de una `dining_table`.
- **orders es el centro:** `OrderService.create` (`orders/application/OrderService.java:130-196`) bloquea caja, verifica pase de mesa, consume FEFO, guarda `order_item_lot` y notifica.
- **billing → internos de orders** (`lockOpenOrders`, `closeOrders`).
- **shared no es neutral:** `BusinessDataValidator` importa billing; los seeders importan casi todo.
- **Invariante valiosa a conservar:** orden de bloqueos `advisory (ORDERS_LOCK_KEY) → sesión de caja → mesa → pedidos → producto → lotes` (D76, D78).

Recomendación: mantener monolito modular y refactorizar en sitio; no intentar módulos independientes.

### 2.2 Esquema y migraciones (V1-V16)

| V | Contenido | Para la nueva app |
|---|---|---|
| V1 | Baseline vacío | — |
| V2 | `app_user` (4 roles) | Reutilizar |
| V3 | `category`, `product` (+ temporadas), `stock_lot`, `stock_movement` | **Rehacer**: sin lotes ni temporadas |
| V4 | `dining_table` (número, token QR, PIN) | Reutilizar |
| V5 | `customer_order`, `order_item`, `order_item_lot` | **Rehacer**: estado por plato, sin lotes |
| V6 | `notification` | Reutilizar |
| V7 | `cash_session` (índice único parcial: una sola abierta), `cash_movement`, `cash_count` | Reutilizar |
| V8 | `bill`, `bill_line` (un medio por comprobante) | **Rehacer** con `bill_payment` |
| V9 | `output_type` (Merma, Producto dañado, Consumo interno, Ajuste) | Reutilizar (lista pendiente de confirmar, ítem 11) |
| V10 | `approval_code` varchar(40) | Reutilizar |
| V11 | Referencia de transferencia, `cash_reconciliation` | Reutilizar |
| V12 | `dining_table` admite TAB (`kind`, `customer_name`, `ticket_number`, `tab_ticket_seq`) | **Excluir** (en un esquema nuevo `number`, `qr_token` y `pin` vuelven a NOT NULL) |
| V13 | Categoría con descripción/activa, producto con unidad de control y compra, `previous_stock/new_stock/origin` en movimientos | Reutilizar (`previous/new` sirve a la existencia por cantidad) |
| V14 | `idempotency_key` | Reutilizar (añadir purga por antigüedad) |
| V15 | NEQUI/DAVIPLATA, marcas `legacy` | Reutilizar sin las marcas `legacy` (no hay datos históricos) |
| V16 | Observaciones, instantánea del conteo, cierre con cuentas abiertas | Reutilizar |

Funcionalidades excluidas y su enredo con el núcleo:

| Función | Dónde vive | Enredo |
|---|---|---|
| Lotes/FEFO/vencimientos | `stock_lot`, `order_item_lot`, `stock_movement.lot_id`, `InventoryService.consume/returnToLots`, `LotAllocation` | **Muy alto**: la existencia es `sum(lot.quantity_available)` en menú, pedidos, inventario, dashboard y CSV |
| Baja de vencidos | `EXPIRED_WRITE_OFF`, estados EXPIRING/HAS_EXPIRED, alertas del dashboard | Medio |
| Temporadas | `product.season_*`, `ProductState.OUT_OF_SEASON`, DTOs, validación en `OrderService` | Medio |
| Cuenta de cliente (TAB) | V12, `/tables/tabs`, `AccountLabels`, `OrderService.create`, `ReportQueries` (`kind='TABLE'`) | Medio-alto |
| Recetas | Ninguno | Limpio |

### 2.3 Endpoints (prefijo `/api/v1`, errores `ProblemDetail`)

| Controlador | Rutas y roles (A admin, C cajero, W mesero, K cocina) |
|---|---|
| auth | `POST /auth/login` (público); `GET /auth/me` |
| users | `GET /users/waiters` (A, C); `GET/POST /users`, `PATCH /users/{id}/active`, `POST /users/{id}/password` (A) |
| categories, products | Lectura todos; escritura A |
| inventory, output-types | Todo A (incluye `lots`, `expired/write-off`, `products/{id}/lots`, que no aplican) |
| tables | `GET /tables`, `/{id}/account`, `POST /resolve` (A, C, W); `POST /tables`, `rotate-token`, `qr-sheet`, `PATCH active` (A); `/tabs` (no aplica) |
| orders | `POST /orders` (A, C, W; `Idempotency-Key`); `cancel` (A, C); `start` (A, K); `ready` (A, K, W); `notify-again` (A, K); `deliver` (A, W); `GET /orders`, `/summary` (A, C); `/mine` (W) |
| kitchen | `GET /kitchen/board` (A, K) |
| billing | `open-accounts`, `bills` (A, C); `POST /billing/tables/{id}/pay` (`Idempotency-Key`) |
| cash | `GET /cash/current` (A, C); **todo lo demás solo A** |
| reports | dashboard (A, C); monthly, xlsx y CSV (A) |
| notifications | `stream-ticket`, `unread`, `read` (todos); `GET /notifications/stream?ticket=` (SSE, `permitAll` y ticket de un solo uso) |
| health | `GET /health` (público) |

Eventos SSE: `order-changed {orderId, tableId, status}`, `notification`, `heartbeat`. Los emisores viven en memoria de **una sola instancia** (D9). No se enumeraron los esquemas campo a campo; el contrato exacto sale de los DTO.

### 2.4 Roles reales frente a la demo

Roles idénticos (ADMIN, CASHIER, WAITER, KITCHEN). La autorización va por `@PreAuthorize` en cada método; `SecurityConfig` no tiene reglas por ruta. Spring valida el cuerpo antes que `@PreAuthorize`, así que un rol sin permiso recibe 400 antes que 403.

| Tema | La Cava | Demo / decisión pendiente |
|---|---|---|
| Operar caja | Solo ADMIN (D52) | El cajero opera; el admin consulta (docs/14 ítem 2) |
| Cobrar | A y C | "El admin no cobra" |
| Abrir cuentas | A, C y W | El mesero es dueño de la cuenta (RP-01); el admin no abre |
| Estado | Por pedido; el mesero marca LISTO y ENTREGADO (D63) | Por plato; cocina lo mueve |
| Cocina | Rol "inactivo" en la UI (D64), código intacto | Central |
| Datos del mesero | `GET /tables/tabs` y `/tables/{id}/account` devuelven todo | Solo las propias (RP-01). **Fuga a cerrar** |
| Pantalla de roles y permisos | No existe | Necesaria (I8) |

### 2.5 Pruebas del backend (451 `@Test`; la Fase 5 de La Cava reportó 548 ejecuciones)

- **Integración** (`extends IntegrationTest`): `@SpringBootTest` + MockMvc contra PostgreSQL local `lacava_test` en `localhost:5432` (se cambia con `DB_TEST_URL`). El esquema se limpia al arrancar. Sin Testcontainers (D3). **Nunca apuntar `DB_TEST_URL` a una base real.**
- **Unitarias** sin base: `TokenServiceTest`, `LoginAttemptServiceTest`, `OrderStateMachineTest`, `OrderServiceDistributeTest`, `TablePassServiceTest`, `TableTokenServiceTest`, `SseHubTest`, `CsvWriterTest`, `BusinessDataValidatorTest`, entre otras.

| Paquete | Pruebas | Reutilizable |
|---|---|---|
| cash | 68 | Sí (cierre, `COUNT_STALE`, conciliación, historial, concurrencia) |
| menu | 56 | Parcial (quitar temporadas) |
| inventory | 56 | No (lotes/FEFO; sirven de modelo de las migraciones) |
| orders | 45 | Parcial (idempotencia y concurrencia sí; estado por pedido no) |
| tables | 40 | Parcial (QR/pase sí; `CustomerTabIntegrationTest` no) |
| notifications | 31 | Sí |
| reports | 31 | Sí (la exportación `.xlsx` no tiene prueba propia) |
| billing | 26 | Parcial |
| auth, users, kitchen | 30, 17, 5 | Sí |

Huecos: estado por plato, solicitud de cierre, reapertura, pago combinado, autorización por rol de los datos propios del mesero en `/tables/*`, y que un evento SSE no llegue a otro usuario.

### 2.6 Dependencias (`pom.xml`)

Obligatorias: `webmvc`, `data-jpa`, `validation`, `security`, `security-oauth2-resource-server` (Nimbus), `flyway` + `flyway-database-postgresql`, `postgresql`.
Opcionales: `springdoc-openapi-starter-webmvc-ui` (Swagger deshabilitado en la base), `poi-ooxml` (solo si se hace Excel; la demo deja CSV).
Pruebas: starters `data-jpa-test`, `flyway-test`, `security-test`, `oauth2-resource-server-test`, `validation-test`, `webmvc-test`. Sin Lombok.

### 2.7 Marca de La Cava incrustada

| Dónde | Qué |
|---|---|
| Paquete `co.lacava.gestion` (~190 archivos), artefacto `gestion` | Renombrar |
| `tables/application/TableTokenService.java:28,31` | Prefijo `LACAVA:MESA:` y su regex (la demo usa `MONGUI:MESA:n:TOKEN`) |
| `shared/config/OpenApiConfig.java:21-23` | "La Cava API" y descripción de lotes/FEFO |
| `billing/application/BusinessProperties.java` | Valores por defecto "LA CAVA", "Copas y Tablas", NIT de ejemplo |
| `application.yml` | `spring.application.name`, base `lacava`, emisor JWT `la-cava`, puerto 8081 |
| `seed/carta.json`, `MenuSeedData`, `MenuInitializer`, `LocalDataSeeder` | Carta real de La Cava y claves locales débiles: **no copiar** |
| `prod` profile | `BusinessDataValidator` exige `BUSINESS_*` sin valor por defecto |

## 3. Frontend

Angular 22, componentes standalone, signals, Signal Forms (~20 archivos), CDK, SCSS propio, Vitest. ~33,6k líneas con 54 archivos de pruebas. Todas las versiones deben mantenerse tal cual (ver §6).

### 3.1 Reutilizable tal cual

| Pieza | Archivos |
|---|---|
| Sesión, interceptor, guards | `core/auth/{auth.service,auth.interceptor,auth.guards,role}.ts` (ruta de login fija `/api/v1/auth/login`; clave `SESSION_STORAGE_KEY`) |
| Errores `problem+json` | `core/http/problem.ts` |
| SSE | `core/notifications/sse-client.ts` (ticket de un solo uso, retroceso 1-30 s, fábrica inyectable) |
| Avisos | `core/notifications/{toast.service,notification.service}.ts`, `core/layout/waiter-bell.*` |
| Shell y menú por rol | `core/layout/{shell.*,nav-items.ts}` |
| Impresión | `core/print/{print-html,ticket}.ts` (tirilla 80 mm) |
| Compartido | `shared/{pagination,files/download-file.ts,pipes/cop-currency.pipe.ts,dates/business-date.ts,icons/icon.ts,qr-scanner}` |
| Estilos | `styles/_tokens.scss`, `_forms.scss`, `_breakpoints.scss`, `styles.scss` |

Los eventos SSE (`order-changed`, `notification`) están atados al contrato de La Cava; el contrato de Monguí (`docs/06`: `kds.*`, `item.ready`, `Last-Event-ID`) exige adaptar esa capa.

### 3.2 Retematizar: esfuerzo bajo

Los colores viven en `styles/_tokens.scss` como propiedades `:root`; solo hay 5 literales hexadecimales fuera de él (CSS de impresión y `theme-color`). Mapeo: `--green/--green2` → café u oliva, `--gold` → terracota o amarillo maíz, `--cream` se mantiene. Falta cambiar logo (`shared/brand/brand-logo.ts`), `public/favicon.svg`, `index.html`, títulos "· La Cava" (12 sitios en `app.routes.ts`) y encabezados de `bill-ticket.ts`, `comanda-ticket.ts` y `qr-sheet.ts`.

### 3.3 Pantallas frente a la demo

| Área | Estado | Nota |
|---|---|---|
| Resumen | Parcial | Quitar alertas `expiring/expired` (`dashboard.model.ts:34-35`); falta estado del salón |
| Mesas/QR | Parcial | `tables-admin`, `tables-board`, `qr-sheet`, `qr-scan-dialog` existen **sin ruta**; la entrada actual es por cuenta de cliente |
| Pedidos | Parcial | Por pedido, no por plato |
| Cocina | Parcial | Sin flujo por plato |
| Menú y categorías | Presente | Con temporadas y campo `icon` (Monguí usa fotos). `menu-page` (1.190 líneas) |
| Inventario | Parcial | ~mitad es lotes (`lot-in-form`, `lot-out-form`, `lot-detail`); hay que reescribir formularios y modelo |
| Caja/arqueo/historial | Presente | Desajuste de roles |
| Cobro/comprobante | Presente | Un solo medio |
| Informes | Presente | Orientado a CSV; el backend genera Excel |
| Usuarios | Presente | |
| Roles y permisos | Falta | |

Cuentas de cliente (`waiter-tabs`, `open-tab-dialog`, `table-account-*`): reescritura, no edición.

### 3.4 Rutas por rol frente a la demo

| Ruta | La Cava | Cambio para Monguí |
|---|---|---|
| `/dashboard` | A, C | Cajero reducido (ítem 7) |
| `/mesas` | A, C, W | Admin no abre cuentas |
| `/pedidos` | A, C | Área que la demo no tiene |
| `/caja` | A, C | Cajero opera |
| `/arqueo`, `/arqueo/historial` | A | Cajero opera, admin consulta |
| `/preparacion` | A, K | El admin no marca estados de cocina |
| `/menu`, `/inventario`, `/usuarios`, `/informes` | A | Igual |

El cambio es pequeño: `data.roles` en `app.routes.ts` y `NAV_ITEMS`. El filtro del mesero es solo de frontend.

### 3.5 Pruebas y dependencias

- 54 `*.spec.ts` (Vitest con el constructor `@angular/build:unit-test`, jsdom). Cubren auth, layout, SSE, impresión, caja, cobro, inventario, menú, pedidos y mesas. Sin pruebas: `category-dialog`, `movement-history`, `pay-dialog`, `payment-done`, `close-dialog`, `confirm-dialog`, `tables-page` ni los servicios (salvo notificaciones y salud). Sin e2e. Todo spec ligado a lotes, temporadas, cuentas de cliente o estado por pedido se reescribe.
- Dependencias: `@angular/* ^22.3.0`, `@angular/cdk ^22.3.0`, `rxjs ~7.8.0`, `tslib`; QR: `@zxing/browser ^0.2.1`, `@zxing/library ^0.23.0`, `qrcode ^1.5.4` (opcional si el QR de Monguí difiere); desarrollo: `typescript ~6.0.2`, `vitest ^5.0.0`, `jsdom ^31.0.0`, `prettier ^3.8.1`.
- Compilación: servidor en 4201, proxy `/api` → `http://localhost:8081` con `timeout: 0` y `Accept-Encoding: identity` (necesario para SSE). Presupuestos de producción: 500 kB aviso / 1 MB error inicial; estilo de componente 4 kB / 8 kB (`menu-page.scss` de 629 líneas puede toparlo). Sin `src/environments`: la API es relativa `/api/v1` y asume proxy inverso.

## 4. Despliegue y configuración

Los scripts de `deploy/` son locales salvo `remote-install.sh`, que corre en el servidor. Ninguno ejecuta nada remoto por sí solo, pero `deploy.sh` usa `ssh/scp`. **No se usó acceso remoto.** La guía nunca se instaló en producción (doc 11: "sin plan ni autorización").

| Archivo | Uso | Cambios |
|---|---|---|
| `lib.sh`, `nginx/rate-limit.conf`, `.gitattributes`, `.gitignore` | Genéricos | Ninguno |
| `render.sh` | `sed` de `APP_NAME/PORT/DOMAIN/DB_NAME` sobre plantillas | Renombrar plantillas a nombres genéricos |
| `build-release.sh` | jar + `npm ci && npm run build` + `tar.gz` | Valor por defecto del `.conf` y ruta `frontend/dist/frontend/browser` |
| `deploy.sh` | scp + ssh + instalador remoto | Casi genérico; requiere SSH |
| `remote-install.sh` | Layout `/opt/<app>`, health `/api/v1/health` hasta 90 s, rollback automático | **Línea 20 rechaza todo salvo `APP=lacava` y `PORT=8081`**; parametrizar |
| `nginx/site*.conf.template` | HTTPS, HSTS, CSP, SSE sin búfer, límite de login | CSP, ruta SSE y texto `lacava ok` |
| `systemd/lacava.service.template` | Usuario/grupo, heap, `prod` | Renombrar; ajustar heap |
| `env/lacava.env.example` | Variables (valores vacíos) | Quitar o revisar `BUSINESS_*`, `QR_SECRET`, `MENU_SEED_ENABLED` |
| `tests/run-tests.sh` | Pruebas locales de los scripts con stubs; ~40 aserciones con literales `lacava` | Parametrizar desde el `.conf` |
| `apps/lacava.conf` | Parámetros de la app | Único archivo que cambia por aplicación |
| `out/` | Artefactos (incluye un `tar.gz` de 75 MB) | **No copiar** (ignorado) |

Configuración reutilizable: `application.yml` y `application-prod.yml` (estructura), `application-test.yml`, `backend/.env.example` (solo nombres de variables), `.editorconfig`, `.gitignore`, `mvnw`, `.mvn/wrapper`, `angular.json` (nombre de proyecto `frontend`; `optimization.styles.inlineCritical: false` lo exige la CSP), `proxy.conf.json`, `tsconfig*.json`.

## 5. Estado real de La Cava y hallazgos de higiene

1. **`application-local.yml` está versionado** (desde `9f05cb5`) y tiene cambios locales sin commit. No se leyó. No se copia ni se hereda historial.
2. `backend/.env` no está versionado; solo hay `.env.example` y `deploy/env/lacava.env.example`, con valores vacíos.
3. **El `main` local está desactualizado.** `origin/main` = `32c6b77` (PR #17, 2026-12-01), 25 commits por delante. La rama actual `docs/manual-usuario` (`fa45562`) está 1 commit sobre `origin/main` y solo agrega documentación. La rama `feat/lcv-insumos-recetas` (3 commits) no está integrada y queda fuera.
4. `docs/10-validacion-t5-inventario-fase1.md` contiene rutas locales con nombre de usuario (líneas ~83, 148, 230).
5. Sin archivo `LICENSE`. 104 commits, sin etiquetas. Remoto: GitHub (`la-cava-app`).
6. Binarios que no se copian: `docs/manual-usuario/` (19 archivos, 8,3 MB: docx, pdf, mp4, 16 PNG) y `docs/la_cava_inventario_fase1_demo_historial_actualizada.html`.
7. `.claude/` y `.atl/` no están versionados (D22). `skills-lock.json` bloquea `angular-developer` y `angular-new-app` (genéricos). `lacava-design` y los cuatro agentes (code-explorer, developer, hu-reviewer, test-runner) son de La Cava: solo sirven como esqueleto reescrito. `.mcp.json` está versionado y tiene un campo `env` en el servidor `angular-cli`: **revisar a mano, no copiar a ciegas**.

**Resultado de la Fase 5 de La Cava (doc 12, 2026-12-01, sin cambios de código):** backend `./mvnw clean verify` con 548 pruebas y 0 fallos; frontend `npm test` con 634 y 0 fallos; compilación correcta con 2 avisos SCSS previos; ~25 flujos funcionales correctos; 22 pantallas en 4 anchos sin fallos. Observaciones abiertas: Informes y Dashboard cuentan distinto el producto más vendido (7 u/$91.000 con pedidos abiertos frente a 6 u/$78.000 solo cobrado); abrir el diálogo de cierre de caja guarda el conteo.

**Pendientes de doc 11:** purga por antigüedad de `idempotency_key`; mapa por medio en `CountRequest` (hoy 5 campos); datos de prueba locales (`ZZ-AUDIT-*`, un pedido huérfano y un turno abierto con conteo en cero); migraciones solo aditivas (siguiente libre V17).

## 6. Versiones

No se propone cambiar Java 21, Spring Boot 4.1.3 ni Angular 22.3 / TypeScript 6.0 / Vitest 5. Son las versiones con las que La Cava pasó 548 y 634 pruebas; cambiarlas mezclaría el riesgo del traspaso con el de una actualización. La auditoría de frontend las calificó de "muy nuevas": es una opinión sin verificar, pero de todos modos conviene fijar versiones exactas en el lockfile.

## 7. Funcionalidades que faltan para el alcance de la demo

| Unidad | Trabajo |
|---|---|
| U1 Inventario | Existencia por cantidad (sin lotes); pestaña Categorías; "Retirar de la carta" en la fila; "Ver movimientos" por producto; referencia "Mesa N · Comanda M" |
| U2 Menú | Quitar temporadas; tipo DISH/DIRECT; fotos en lugar de `icon` |
| U3 Caja | Roles (cajero opera); base 0 con aviso; efectivo recibido y vuelto; referencia exigida también en Nequi y Daviplata; **pago combinado** (`bill_payment`, cambios en conciliación y en los CHECK de V8/V11) |
| U4 Informes | Quitar alertas de vencimiento; unificar el criterio de "más vendido"; resumen reducido para el cajero |
| U5 Usuarios | Pantalla de roles y permisos; el admin no se autodesactiva |
| U6 Pedidos y cocina | **Nuevo:** estado por plato, cancelación por plato, mesero dueño de la cuenta, versión de cuenta (`STALE_ACCOUNT`), solicitud de cierre (`PAYMENT_REQUESTED`) y reapertura |
| U7 Regresiones | Adaptar idempotencia, concurrencia y duplicados de notificación |
| Transversal | Cerrar la fuga de datos del mesero en `/tables/*`; prefijo QR `MONGUI:MESA:`; idempotencia obligatoria; configuración de medios de pago por el admin |

## 8. Riesgos

1. Quitar lotes toca a la vez `stock_lot`, `order_item_lot`, V3, V5, V13, `InventoryService`, `OrderService`, `ProductService`, dashboard, CSV y cuatro familias de pruebas.
2. Heredar V1-V16 trae TAB, lotes y temporadas. Se usa baseline nuevo y las migraciones quedan como referencia.
3. Si algún día se comparte base con La Cava (D75), chocarían esquemas y checksums de Flyway.
4. SSE y bloqueo de login en memoria: una sola instancia.
5. Fuga de datos del mesero (§2.4).
6. `idempotency_key` guarda respuestas completas y no se purga.
7. Los ciclos menu↔inventory y orders↔tables encarecen una extracción por módulos.
8. Las pruebas de integración exigen PostgreSQL local y limpian el esquema.
9. El despliegue nunca corrió en producción; validarlo primero en un entorno propio.
10. Las páginas grandes (`menu-page` 1.190 líneas, `order-dialog` 954, `movement-history` 805) son caras de editar y los specs de dominio se rompen con cualquier cambio.
