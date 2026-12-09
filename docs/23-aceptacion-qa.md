# 23. Aceptación y QA: matriz de cobertura de los 14 flujos críticos

Rama `feat/fase-7-paridad-admin`. Documento de solo lectura sobre el código: se revisaron las pruebas reales y el código que ejercitan, no solo sus nombres. Ninguna prueba se ejecutó para escribir este documento.

## 1. Cómo leer la clasificación

Hay tres niveles de prueba ejecutables sin base de datos y uno que la necesita:

| Nivel | Qué prueba | Se ejecuta aquí |
|---|---|---|
| Unitaria con mocks (JUnit/Mockito) | La regla de un servicio, con repositorios simulados | Sí |
| Slice `@WebMvcTest` | `SecurityConfig` real + servicios simulados: solo autorización por rol y forma HTTP | Sí |
| Vitest | Componentes y servicios Angular, API simulada | Sí |
| e2e Playwright | Pantalla real contra una **API simulada** (`frontend/e2e/fixtures.ts`); nada habla con un backend | Sí |
| Integración (`IntegrationTest`) | Contexto Spring completo + PostgreSQL | **No: se omite sin `DB_TEST_URL`** |

Clasificación honesta por flujo:

- **Validado con pruebas ejecutables**: la regla de negocio y su autorización están probadas por pruebas que corren sin BD.
- **Solo con mocks**: las reglas están probadas, pero la integración entre módulos o el SQL real nunca se ejecuta en una prueba automática (ni siquiera omitida). Es lo que ve el piloto como riesgo.
- **Solo con BD real (omitido)**: lo único que prueba el comportamiento real es una prueba de integración que aquí se omite.

Importante: "ejecutable" no significa "contra el sistema real". Que un e2e pase solo demuestra que la pantalla se comporta bien con las respuestas que el propio test inventa. El comportamiento entre módulos (enviar comanda descuenta existencias; cobrar suma a la caja) se prueba con mocks de cada lado, no de punta a punta.

## 2. Matriz

Abreviaturas: BE = backend; SL = slice de seguridad `UsersApiSecuritySliceTest`; IT = integración con BD (omitida).

### 1. Inicio de sesión y permisos
- BE unit: `AuthServiceLoginAttemptsTest` (5.º intento correcto entra; tras 5 fallos incluso la clave correcta es 401; ráfaga concurrente), `AuthServiceTimingTest`, `LoginAttemptServiceTest`, `TokenServiceTest`, `ActiveUserAuthenticationConverterTest` (el rol sale de la BD, no del token).
- SL: `onlyHealthAndLoginAreOpen`, `publicEndpointsAreOpen`, y un test de roles por módulo (cuentas, comandas, cocina, ítems, cancelar, cobro, comprobante, caja, informes, perfil, pedidos, compras, costos).
- Vitest: `login.spec.ts` (401, campos vacíos, servidor caído), `auth.guards.spec.ts`, `auth.interceptor.spec.ts`, `app.routes.spec.ts`, `nav-items.spec.ts`.
- e2e (API simulada): guardas por rol en cada módulo (`guard: ${role} cannot open ${path}`, `${role} neither sees ... nor reaches ...`), `responsive.spec.ts` (login como administrador aterriza en /dashboard).
- IT omitida: `AuthIntegrationTest`.
- Capas: la autorización existe en dos capas, URL (`SecurityConfig`) y método (`@PreAuthorize`), y el slice prueba la URL real. La capa de método no se prueba aislada, pero la regla de URL ya la cubre.
- **Clasificación: validado con pruebas ejecutables.** Residual: el login real contra BD (hash, usuario inactivo) solo en IT omitida.

### 2. Apertura de caja
- BE unit: `CashServiceTest.open`, `openingAmount` (base 0 admitida, negativa 400), `alreadyOpen` (409 CASH_ALREADY_OPEN, también si gana el índice único), `CashSessionTest`.
- SL: `cashOperationsAreAdminOnly`, `adminReachesTheCashService`, `cashAuthorizationBeforeValidation`. Abrir caja es **solo ADMIN**; el cajero cobra pero no abre.
- e2e: `cash.spec.ts` "closed register: open form (0 base warns), open..."; "the administrator opens the register; the cashier collects...". Vitest: `cash-page.spec.ts`.
- IT: no existe ninguna prueba de integración de caja. El índice único "una sola caja abierta" solo se prueba como mock de la excepción.
- **Clasificación: validado con pruebas ejecutables** (regla y permiso); la unicidad real en BD no tiene prueba a ningún nivel.

### 3. Crear cuenta y comanda
- BE unit: `AccountTest` (nace OPEN, versión, solo OPEN admite comanda), `CommandItemTest`, `OrderQueryServiceTest`.
- SL: `accountsDeniedRoles`, `accountsAllowedRoles`, `commandsDeniedRoles`, `commandsValidation` (Idempotency-Key obligatoria, platos vacíos, cantidad 0).
- e2e: `waiter.spec.ts` "add dishes: menu, cart with note, send, and the command appears on the account", "without connection the command is not sent and the cart is kept (FA-04)", "a waiter identifies a table and opens its account". Vitest: `account-page.spec.ts`, `cart.spec.ts`, `order-dialog.spec.ts`.
- IT omitida: `AccountIntegrationTest`, `CommandIntegrationTest`, `TableIntegrationTest`.
- **Clasificación: validado con pruebas ejecutables** (reglas y pantalla). Concurrencia e idempotencia reales: IT omitida.

### 4. Enviar a cocina
- BE unit: `CommandServiceStockTest.sendingDeductsStockForEverySavedDish` y `whenStockFailsNoEventIsPublishedAndTheAccountIsNotTouched`; `NotificationServiceStreamTest`, `StreamHubTest`, `StreamPublisherTest` (distribución por rol).
- SL: `commandsDeniedRoles` (solo mesero envía), `streamOpensWithTheCallersRole`.
- e2e: el envío de `waiter.spec.ts`; `kitchen.spec.ts` solo muestra tableros ya sembrados en el mock.
- IT omitida: `CommandIntegrationTest`, `KitchenIntegrationTest`, `KitchenAlertIntegrationTest`.
- Observación: que la comanda llegue al tablero de cocina en tiempo real (persistir + SSE + lectura de cocina) no la prueba ningún test ejecutable de punta a punta; cada pieza se prueba aislada.
- **Clasificación: solo con mocks** (cada eslabón probado, el encadenamiento solo en IT omitida).

### 5. Cocina prepara y entrega
- BE unit: `ItemStatusServiceTest` (PENDING → IN_PREPARATION → READY → DELIVERED, notificación al pasar a READY, 403 NOT_RESPONSIBLE, 409 STALE_STATE, venta directa), `CommandItemTest.statesOnlyAdvance`.
- SL: `itemStatusRoles` (solo cocina y mesero), `kitchenBoardRoles`, `notificationRoles`.
- e2e: `kitchen.spec.ts` ("Iniciar" mueve el plato, doble clic una sola petición, error deja el estado), `waiter.spec.ts` ("Listos" + "Entregado", banner "¡Pedido listo!"). Vitest: `kitchen-page.spec.ts`, `ready-page.spec.ts`, `alerts.service.spec.ts`, `sse-parser.spec.ts`.
- **Clasificación: validado con pruebas ejecutables.** La entrega SSE real entre dos navegadores solo se verifica a mano (guion, sección 4).

### 6. Cobro y comprobante
- BE unit: `PaymentServiceTest` (Σ pagos = total; CASH_CLOSED; STALE_ACCOUNT; CLOSE_NOT_REQUESTED; UNDELIVERED_ITEMS; método repetido; referencia obligatoria en Nequi/Daviplata/transferencia; UNIQUE por cuenta → 409), `PaymentReceiptServiceTest` (cada cajero solo lee el suyo), `PaymentRequestsTest`, `PaymentReceiptResponseTest`, `CashierActivityServiceTest`.
- SL: `paymentRoles` (solo CASHIER), `paymentReceiptRoles`, `paymentMethodsRoles`, `cashierActivityIsCashierOnlyAndUsesTheTokenIdentity`.
- e2e: `payments.spec.ts` (cobro con dos medios, Nequi con referencia, efectivo recibido y cambio, ticket 80 mm, STALE_ACCOUNT, UNDELIVERED_ITEMS, CASH_CLOSED), `cashier-activity.spec.ts`. Vitest: `payments-page.spec.ts`, `payment-receipt.spec.ts`, `my-activity.spec.ts`.
- IT: no existe ninguna integración de pagos. El SQL de `JdbcCashierActivityQueries` no se ejecuta en ninguna prueba.
- **Clasificación: validado con pruebas ejecutables** para reglas, permisos y pantalla; **la actividad del cajero (SQL real) sin prueba a ningún nivel.**

### 7. Descuento de inventario al enviar
- BE unit: `SaleStockServiceTest` (modo artículo y modo receta, demanda sumada antes de validar, nada se descuenta si un artículo falta, existencia exacta llega a cero, artículo inactivo, bloqueo en orden ascendente de id, clave única contra duplicado), `CommandServiceStockTest`.
- e2e/Vitest: `menu.spec.ts` (modos, recetas, disponibilidad), `inventory.spec.ts`, `inventory-page.spec.ts`.
- IT omitida: `InventoryIntegrationTest` (incluye `concurrentExitsNeverOversell`, `concurrentMixedMovementsKeepTheLedgerBalanced`), `InventoryUnitsRecipesIntegrationTest`.
- Lo que **no** prueba ningún test ejecutable: que enviar una comanda real deje el saldo de `inventory_items` reducido y un movimiento SALE guardado. `CommandServiceStockTest` simula `SaleStockService`; `SaleStockServiceTest` simula los repositorios.
- Permisos del inventario: antes de este trabajo, "solo ADMIN" se probaba únicamente en la IT omitida `InventoryIntegrationTest.permissions` (ver brecha B1, ya cubierta).
- **Clasificación: solo con mocks** para el efecto real sobre el saldo; **solo con BD real (omitido)** para la concurrencia y el saldo contable.

### 8. Cancelación y reversión (SALE_REVERSAL)
- BE unit: `ItemCancellationServiceTest` (mesero responsable cancela PENDING; REQUIRES_APPROVAL si ya salió de PENDING; admin cancela directo; NOT_RESPONSIBLE; DELIVERED/CANCELLED no cancelan; cuenta no OPEN → 409; bebida directa ya entregada no repone; `verify(stock).restore(...)`), `SaleStockServiceTest.restoreReturnsExactlyWhatWasDeductedIgnoringTheCurrentRecipe`, `restoreOfADirectDrinkUsesTheOriginalMovement...`, `restoreDoesNothingWithoutADeductionOrWhenAlreadyRestored` (idempotente), `restoreWorksOnAnInactiveItem`; `CommandItemTest.cancelFromLiveStates`.
- SL: `cancelItemRoles` (solo mesero y admin).
- Vitest: `account-page.spec.ts`, `orders-page.spec.ts` (acciones de cancelar). e2e: no hay un e2e de cancelación (ni `waiter.spec.ts` ni `admin-supervision.spec.ts`).
- IT omitida: `ItemCancelIntegrationTest`.
- **Clasificación: solo con mocks** (reglas y reposición exacta bien probadas por unidad; que el movimiento SALE_REVERSAL se persista y el saldo vuelva solo en IT omitida). Sin e2e de cancelación.

### 9. Registro de compra
- BE unit: `PurchaseServiceTest` (borrador con varias líneas calcula subtotales y total y no toca existencias; redondeo; cantidades/costos inválidos; desbordes; un artículo una vez; proveedor inactivo; documento repetido por proveedor; unidad convertible; edición reemplaza líneas; recibida/cancelada no se edita), `SupplierServiceTest`.
- SL: `procurementRequiresASession`, `procurementIsAdminOnly`, `adminManagesSuppliers`, `adminManagesPurchases` (validación del cuerpo, sin DELETE).
- e2e: `procurement.spec.ts` (ciclo completo, líneas inválidas bloqueadas, editar/cancelar). Vitest: `purchases-page.spec.ts`, `purchase-detail-page.spec.ts`, `purchase.model.spec.ts`, `suppliers-page.spec.ts`.
- IT: ninguna de compras. La unicidad real (proveedor+documento) en BD no tiene prueba a ningún nivel.
- **Clasificación: validado con pruebas ejecutables.**

### 10. Recepción de compra
- BE unit: `PurchaseServiceTest.receivingEntersEveryLineWithItsTraceabilityAndClosesThePurchase`, `aSecondReceptionRegistersNothing`, `aCancelledPurchaseCannotBeReceived`, `ifOneLineFailsTheWholeReceptionFailsAndThePurchaseStaysADraft`, `aPurchaseOfAnInactiveSupplierCannotBeReceived`; `InventoryServicePurchaseTest` (suma sobre la existencia previa, presentación con su cantidad base, límite de existencias, unidad incompatible).
- SL: `adminManagesPurchases`, `doubleReceptionAnswers409` (409 ALREADY_RECEIVED).
- e2e: `procurement.spec.ts` "the whole cycle: ... confirm reception -> stock rises -> a second reception changes nothing", "the second reception from a stale screen...".
- Limitación: "todo o nada" (rollback) se prueba suponiendo una excepción en un mock; la atomicidad transaccional real (`@Transactional`) no se ejecuta en ninguna prueba.
- **Clasificación: solo con mocks** para el efecto real en BD (transacción y saldo); reglas bien cubiertas.

### 11. Trazabilidad en el historial de inventario
- BE unit: `InventoryServicePurchaseTest.receivingALineAddsTheStockAndKeepsTheFullPurchaseTrace`. Nuevo en este trabajo: `InventoryRolesSliceTest.adminReadsTheMovementHistory` (la consulta llega al servicio con sus filtros) y `inventoryIsAdminOnly`.
- Vitest: `inventory-page.spec.ts` "traces a purchase entry (purchase, supplier, costs) and tells it apart from manual entries...". e2e: `procurement.spec.ts` (tras recibir, el historial muestra "Entrada por compra", #compra, proveedor y costo unitario), `inventory.spec.ts` "the history dialog lists who, when, how much and why...".
- IT omitida: `InventoryIntegrationTest.history`, `historyDateFilter`; `V7/V8MigrationTest`, `V9MigrationTest` (migraciones). No hay prueba de la migración que agrega purchase_id/supplier_id/costos al movimiento.
- Observación: `InventoryService.history` (paginación, rango de fechas, nombre del usuario) no tiene prueba unitaria; solo IT omitida.
- **Clasificación: solo con mocks** (el dato de trazabilidad se verifica en el objeto que arma el servicio y en lo que la pantalla muestra de una respuesta inventada; la lectura real del historial, solo IT omitida).

### 12. Costos y Rentabilidad
- BE unit: `CostingServiceTest` (kg→g, l→ml, sin redondeo prematuro, presentación por bulto, receta incompleta sin margen, sin compras, modo ITEM, NONE, margen negativo, ordenar/filtrar/paginar, solo lectura).
- SL: `costingIsAdminOnly`, `adminReadsCosting` (JSON del listado y desglose, sin verbos de escritura).
- e2e: `costing.spec.ts` (6 pruebas + roles). Vitest: `costing-page.spec.ts`, `costing.model.spec.ts`.
- **Sin ninguna prueba**: `JdbcCostQueries` (el SQL que elige "la compra más reciente" por artículo). `CostingServiceTest.lastPurchaseWins` simula que la consulta devuelve una fila por artículo. Una consulta mal escrita daría costos errados con todas las pruebas en verde.
- **Clasificación: solo con mocks** (cálculo validado; el SQL de origen de los costos no se ejecuta en ninguna prueba).

### 13. Informes
- BE unit: `SalesReportServiceTest` (mes por defecto en zona Bogotá, totales, promedio, medios, productos, cocina, rango máximo 366 días, formato), `CsvWriterTest`.
- SL: `salesReportRoles` (solo ADMIN), `urlRulesDoNotShadowOtherModules`.
- e2e: `reports.spec.ts` (rango libre, rango incompleto rechazado, descargas CSV con BOM y totales). Vitest: `reports-page.spec.ts`, `csv.spec.ts`, `dashboard.model.spec.ts`, `admin-dashboard.spec.ts`.
- **Sin ninguna prueba**: `JdbcReportQueries` (el SQL de los agregados: ventas, medios, productos, tiempos de cocina). `SalesReportServiceTest` simula sus resultados.
- **Clasificación: solo con mocks.**

### 14. Cierre de caja (arqueo)
- BE unit: `CashServiceTest` (`currentExpected` = base + cobros en efectivo + ingresos − egresos; `saveCount` 11 denominaciones; `saveCountReplaces`; `closeNeedsCount` 409 COUNT_REQUIRED; `closeStale` 409 COUNT_STALE; `closeWithShortage` no bloquea; `detailOfAClosedSessionUsesTheStoredFigures`), `CashHistoryServiceTest`, `CashSessionTest`.
- SL: `cashOperationsAreAdminOnly`, `currentCashRoles`, `cashHistoryIsAdminOnly`, y los cinco tests P1 de idempotencia de movimientos.
- e2e: `cash.spec.ts` (arqueo con faltante, exacto, sobrante; cierre; COUNT_STALE; historial; idempotencia). Vitest: `arqueo-page.spec.ts`, `cash-history-page.spec.ts`.
- Limitación: el "efectivo esperado" suma pagos en efectivo; en `CashServiceTest` los totales de pagos son valores de un mock. Que un cobro real aparezca en el esperado de la caja solo lo prueba la prueba e2e con API simulada que lo da por hecho.
- **Clasificación: validado con pruebas ejecutables** para las reglas del arqueo; la suma real pago→esperado de caja es "solo con mocks".

## 3. Resumen de la clasificación

| Clasificación | Flujos | Cantidad |
|---|---|---|
| Validado con pruebas ejecutables | 1, 2, 3, 5, 6, 9, 14 | 7 |
| Solo con mocks | 4, 7, 8, 10, 11, 12, 13 | 7 |
| Solo con BD real (omitido) | ninguno íntegro; los flujos 7 y 8 dependen además de IT omitidas | 0 |

Ningún flujo está respaldado únicamente por una IT omitida: todos tienen al menos pruebas unitarias o de slice. Pero siete flujos tienen su efecto cruzado entre módulos (descuento, reversión, traza, costos, informes) probado solo con mocks, y los 7 flujos "validados" lo están en cuanto a reglas y permisos, no a integración real. Reglas de lectura del cuadro: 1, 2, 3, 5, 6, 9 y 14 se pueden dar por buenos para el piloto tras el guion manual; los siete restantes necesitan que el guion manual (sección 4) haga de prueba de integración.

## 4. Brechas encontradas

| # | Brecha | Gravedad | Estado |
|---|---|---|---|
| B1 | Los permisos de `/api/v1/inventory/**` (existencias, historial/trazabilidad, recetas, vínculos) y de `/api/v1/menu/availability` solo tenían prueba en la IT omitida `InventoryIntegrationTest.permissions`. Ningún test ejecutable comprobaba que cajero, mesero y cocina no lean ni muevan inventario. | Alta: el inventario contiene costos y existencias | **Cubierta** con `backend/src/test/java/co/mongui/gestion/acceptance/InventoryRolesSliceTest.java` (sin ejecutar) |
| B2 | Los SQL de `JdbcCostQueries`, `JdbcReportQueries` y `JdbcCashierActivityQueries` no se ejecutan en ninguna prueba (ni en las omitidas): no existe integración de costos, informes ni actividad del cajero. | Alta para Costos e Informes: una consulta errada dejaría todo en verde | Abierta; requiere BD. Cubrir con el guion manual (flujos 6, 12, 13) y, después, una IT con datos sembrados |
| B3 | No existe ninguna integración de caja, pagos ni compras: unicidad "una sola caja abierta", UNIQUE(account_id) del pago, unicidad proveedor+documento, atomicidad de la recepción. Solo se prueban como mocks de excepción. | Media-alta | Abierta; requiere BD |
| B4 | `InventoryService.history` (filtros, paginación, rango) y la persistencia de la traza de compra en el movimiento no tienen prueba unitaria; solo la IT omitida. | Media | Abierta |
| B5 | No hay e2e de cancelación de platos ni de reposición de existencias (solo unidad y Vitest). | Media | Abierta; el guion manual lo cubre (flujo 8) |
| B6 | Ningún e2e es contra el backend real; todo el cruce front-back descansa en que `fixtures.ts` imite bien los contratos. Un cambio de contrato (campo renombrado) no rompe ningún test. | Media | Abierta; el guion manual lo cubre |
| B7 | `SecurityConfig` y `UsersApiSecuritySliceTest` tienen cambios sin confirmar en el árbol de trabajo; las pruebas de roles de costos dependen de ellos. | Baja (proceso) | Verificar que se ejecuten con la suite completa antes del piloto |
| B8 | Nueve servicios (`PurchaseService`, `AccountService`, `CashService`, `InventoryService`, `PresentationService`, `CategoryService`, `ProductService`, `PaymentService`, `TableService`) capturan `DataIntegrityViolationException` de forma genérica y la convierten en un mensaje fijo, como hacía `SaleStockService` antes de D1. No hay defecto probado, pero podrían ocultar un error real (p. ej. una columna corta). | Baja | Abierta; posible revisión futura, no se refactorizó |

Sin bloqueantes por prueba ausente en reglas de seguridad tras B1. Los bloqueantes para operar son operativos (sección 6).

## 5. Guion de aceptación manual para el piloto del restaurante

Ejecutar una persona contra una **instalación real** (backend + PostgreSQL + frontend desplegados), no el mock. Usuarios: un ADMIN, un CASHIER, dos WAITER (A y B) y un KITCHEN. Preparar: 3 artículos de inventario (uno por cada modo: artículo directo, receta, no controlado) con existencias conocidas, 1 proveedor, 1 mesa activa con QR/PIN. Anotar los valores iniciales antes de empezar. Marcar cada paso OK/FALLA con hora y quién lo hizo.

### 1. Inicio de sesión y permisos
1. Iniciar sesión con cada uno de los 5 usuarios. Esperado: cada rol aterriza en su pantalla (ADMIN en Dashboard; mesero en Mesas/Cuentas; cajero en Cobros; cocina en el tablero).
2. Contraseña incorrecta una vez. Esperado: "Usuario o contraseña incorrectos", sin revelar si el usuario existe.
3. Cinco intentos fallidos seguidos y luego el correcto. Esperado: la cuenta queda bloqueada temporalmente (también con la clave correcta); anotar cuánto dura.
4. Con el mesero, pegar a mano la URL de `/inventario`, `/informes`, `/costos`, `/compras`, `/caja`. Esperado: redirige, y con el cajero igual para cada ruta de administración.
5. Cerrar sesión y usar el botón Atrás. Esperado: pide iniciar sesión.

### 2. Apertura de caja
1. Con el CASHIER intentar cobrar sin caja abierta. Esperado: aviso de que el administrador debe abrir caja; la cuenta queda intacta.
2. Con el ADMIN abrir caja con base de 50.000. Esperado: turno abierto con quién y la hora.
3. Intentar abrir una segunda caja. Esperado: rechazo "ya hay una caja abierta".
4. Abrir con base 0 en un entorno de prueba. Esperado: advertencia pero permitido.

### 3. Crear cuenta y comanda
1. Mesero A identifica la mesa con número y PIN (y otra vez con QR). Esperado: se abre una cuenta a su nombre; PIN errado no dice qué parte falló.
2. Agregar 2 platos (uno por cada modo de inventario) con una nota y enviar. Esperado: la comanda aparece en la cuenta con sus platos en PENDING.
3. Cortar la conexión del teléfono y enviar. Esperado: no se envía, el carrito se conserva; al volver la red se puede enviar una sola vez (sin duplicado).
4. Mesero B intenta modificar la cuenta del A. Esperado: rechazado (no es responsable).

### 4. Enviar a cocina
1. Tras enviar (paso 3.2), en el tablero de cocina. Esperado: aparece la comanda con mesa, platos y nota resaltada, **sin precios**, en pocos segundos y sin recargar.
2. Imprimir el ticket de cocina. Esperado: nombre del negocio y sin dinero.
3. Enviar con un artículo sin existencias suficientes. Esperado: rechazo claro; la comanda no se crea y la cuenta no cambia.

### 5. Cocina prepara y entrega
1. Cocina pulsa Iniciar en un plato. Esperado: pasa a "En preparación".
2. Cocina lo pasa a Listo. Esperado: el mesero responsable recibe el aviso "¡Pedido listo!" (banner y sonido) y la lista "Listos"; el mesero B no lo recibe.
3. El mesero responsable marca Entregado. Esperado: el aviso desaparece y queda la hora de entrega.
4. Con el mesero B intentar entregar. Esperado: rechazado.
5. Un plato de venta directa (bebida): nace listo y lo entrega el mesero.

### 6. Pago y comprobante
1. Mesero solicita el cierre de la cuenta. Esperado: pasa a "por cobrar". Con un plato sin entregar el cajero no puede cobrar (aviso "plato sin entregar").
2. Cajero cobra: combinación efectivo + Nequi (con referencia obligatoria). Esperado: la suma debe igualar el total; sin referencia en Nequi lo rechaza; la cuenta pasa a cerrada.
3. Cobro en efectivo con billete mayor al total. Esperado: muestra el cambio y el comprobante lo guarda.
4. Abrir el comprobante e imprimir. Esperado: ticket de 80 mm con nombre, dirección y teléfono configurados, cada línea con su referencia y total.
5. Con el otro cajero intentar abrir ese comprobante. Esperado: 404.
6. **Mi actividad** del cajero. Esperado: total aplicado, cantidad y desglose por medio igual a lo cobrado (contrastar con una suma a mano; esta consulta SQL no tiene prueba automática, brecha B2).

### 7. Descuento de inventario al enviar
1. Antes de enviar, anotar existencias de los 3 artículos. Después del envío (paso 3.2), en Inventario (ADMIN). Esperado: cada artículo bajó exactamente la cantidad por venta o por receta; el producto no controlado no cambia.
2. Historial del artículo. Esperado: un movimiento de venta por plato con quién y cuándo, y el saldo coincide con el nuevo.
3. Enviar varias comandas a la vez desde dos teléfonos con el mismo artículo y poca existencia. Esperado: nunca queda saldo negativo; una de las comandas se rechaza.

### 8. Cancelación y reversión
1. Mesero responsable cancela un plato PENDING. Esperado: cancelado con quién y cuándo, no se cobra, y las existencias vuelven (movimiento de reversión SALE_REVERSAL en el historial; el saldo igual al inicial).
2. El mesero intenta cancelar un plato que ya está en preparación. Esperado: pide aprobación del administrador.
3. ADMIN cancela uno en preparación y uno listo. Esperado: cancela directo y **no repone** las existencias: un plato de cocina que ya está en preparación o listo consumió sus ingredientes (política D2; solo se repone un plato PENDING o una venta directa lista y sin entregar). El saldo no cambia y no aparece SALE_REVERSAL.
4. Intentar cancelar un plato entregado. Esperado: no se puede.
5. Cancelar dos veces el mismo plato (doble clic o dos dispositivos). Esperado: las existencias se reponen una sola vez.
6. ADMIN cancela una bebida directa en estado READY, aún no entregada. Esperado: cancela directo y repone las unidades (SALE_REVERSAL, saldo igual al de antes de enviarla). Si el mesero intenta lo mismo, pide aprobación del administrador. Una bebida ya entregada no se cancela (paso 4).

### 9. Registro de compra
1. ADMIN crea proveedor y una compra con 2 líneas (kg y bulto/presentación) con fecha de hoy y documento. Esperado: queda en borrador con subtotales y total correctos; las existencias **no** cambian.
2. Repetir el mismo documento del mismo proveedor. Esperado: rechazado.
3. Cantidad 0 o costo negativo. Esperado: bloqueado en pantalla.
4. Editar el borrador cambiando una línea y cancelar otro borrador. Esperado: total recalculado; cancelar no mueve inventario.
5. Un cajero o mesero abre `/compras`. Esperado: no hay acceso.

### 10. Recepción de compra
1. Recibir la compra del paso 9.1. Esperado: las existencias suben exactamente en la cantidad convertida a la unidad base (50 kg = 50.000 g si el artículo es en gramos); la compra pasa a recibida y no se edita.
2. Recibirla otra vez (desde otra pestaña desactualizada). Esperado: aviso de ya recibida; sin segunda entrada.
3. Compra a proveedor inactivo: no debe poder recibirse.
4. Si se puede forzar un fallo en una línea, la compra no debe recibirse a medias (todo o nada).

### 11. Trazabilidad en el historial de inventario
1. En Inventario, historial del artículo recibido. Esperado: movimiento "Entrada por compra" con enlace a la compra (#), proveedor y costo unitario y de línea correctos.
2. Entradas manuales, salidas y ajustes no muestran traza inventada.
3. Filtrar por fechas y paginar. Esperado: orden del más reciente al más antiguo y rangos válidos (esta consulta no tiene prueba unitaria, brecha B4).
4. Cajero y mesero llaman al historial (por la URL o la API). Esperado: sin acceso.

### 12. Costos y Rentabilidad
1. Con la compra del paso 10.1, abrir Costos. Esperado: el producto con receta muestra costo estimado = Σ(cantidad × último costo por unidad base); margen y % coherentes con el precio (calcular a mano un producto).
2. Hacer una segunda compra más cara del mismo artículo y recibirla. Esperado: el costo del producto pasa al **último** costo (no al promedio).
3. Producto con un insumo sin compras. Esperado: "incompleto", sin margen, nombra el insumo (no inventa costo).
4. Producto sin inventario: "no controlado", sin margen. Ordenar por margen y buscar por nombre.
5. Es solo lectura: no hay botones de edición. Cajero/mesero/cocina no entran.
(El SQL del "último costo" no tiene prueba automática: este paso es la única verificación. Brecha B2.)

### 13. Informes
1. Tras las ventas del día, abrir Informes del mes y del día. Esperado: total vendido, número de cuentas y promedio igual a la suma a mano de los comprobantes; desglose por medio de pago coincide con los cobros; productos más vendidos y tiempos de cocina razonables.
2. Las ventas canceladas no se cuentan. Un día sin ventas muestra promedio 0.
3. Descargar CSV de ventas (abrir en Excel: tildes bien, totales iguales a pantalla), de inventario y movimientos, y de historial de caja.
4. Rango incompleto o de más de 366 días: lo rechaza. Cajero/mesero/cocina: sin acceso.

### 14. Cierre de caja (arqueo)
1. Registrar un ingreso y un egreso de caja con concepto. Esperado: un egreso mayor al efectivo esperado se rechaza.
2. Calcular a mano: esperado = base + cobros en efectivo + ingresos − egresos. Comparar con "esperado" de la pantalla (confirma que los cobros reales entran a la caja).
3. Cerrar sin contar. Esperado: rechazado (conteo obligatorio).
4. Contar por denominación con un faltante, guardar. Esperado: diferencia y resultado (faltante).
5. Registrar un movimiento nuevo **después** del conteo y cerrar. Esperado: rechazado por conteo desactualizado; reguardar y cerrar.
6. Cierre con diferencia. Esperado: se cierra y deja registrada la diferencia (no bloquea).
7. Historial de caja. Esperado: el turno con quién abrió y cerró, esperado, contado y diferencia.
8. Intentar cobrar después del cierre. Esperado: bloqueado hasta que el administrador abra otra caja.
9. Repetir el envío de un movimiento con mala red (reintento). Esperado: se registra una sola vez.

### Cierre del piloto
- Cualquier FALLA en 7, 8, 10, 12, 13 o 14 es **bloqueante**: son los flujos cuyo efecto real no tiene prueba automática.
- Conservar capturas del comprobante, del historial de inventario con traza, de Costos y del arqueo cerrado.

## 6. Lo que considero bloqueante para operar el restaurante

No hay una falla comprobada: los hallazgos son de cobertura, no de comportamiento roto. Lo que impide declarar el sistema listo sin reservas:

1. Los tres SQL crudos (`JdbcCostQueries`, `JdbcReportQueries`, `JdbcCashierActivityQueries`) nunca se ejecutan en una prueba. Hasta correr el guion manual (flujos 6, 12 y 13) con datos reales, los números de Costos, Informes y Mi actividad no están verificados.
2. Los efectos entre módulos (descuento y reversión de existencias, recepción de compra, cobro → efectivo esperado) solo tienen prueba con mocks. Ejecutar completos los pasos 7, 8, 10 y 14 del guion antes de abrir.
3. Con `DB_TEST_URL` apuntando a una base **de pruebas desechable** (nunca la de producción) conviene ejecutar `InventoryIntegrationTest`, `CommandIntegrationTest`, `ItemCancelIntegrationTest` y `KitchenIntegrationTest`, que hoy se omiten, y registrar el resultado aquí.

## 7. Archivos creados en este trabajo

- `docs/23-aceptacion-qa.md` (este documento).
- `backend/src/test/java/co/mongui/gestion/acceptance/InventoryRolesSliceTest.java`: 3 pruebas de slice sin BD (permisos de inventario solo ADMIN con 401/403 y sin invocar servicios; consulta del historial por ADMIN; disponibilidad del menú abierta al personal). **No se ejecutó** (la instrucción prohíbe ejecutar mvn); se escribió imitando `UsersApiSecuritySliceTest`. Importa `SecurityConfig` por nombre mediante un `ImportSelector` porque la clase no es pública; si el contexto falla al cargar algún controlador nuevo por un bean sin simular, basta añadir su `@MockitoBean`.
