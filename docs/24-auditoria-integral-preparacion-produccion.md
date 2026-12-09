# 24. Auditoría integral de preparación para producción

Fecha de ejecución: 2026-12-08. Rama `feat/fase-7-paridad-admin` (en el momento de la auditoría, árbol con cambios sin confirmar, ver H-02). Auditoría **de solo lectura sobre el código**: no se modificó funcionalidad, no hubo commit, push, PR ni despliegue. Los únicos datos escritos fueron datos de prueba en la base aislada `mongui_flow` (PostgreSQL 17.12, puerto 5433). Las secciones 1 a 13 conservan el estado de la auditoría original; las correcciones posteriores (H-01, H-02, H-08, H-09), su evidencia y los commits están en las secciones 14 a 16.

## 1. Alcance y entorno

| Componente | Uso |
|---|---|
| Frontend | `ng serve` propio en `:4203` (proxy a `:8092`), Chrome real vía Playwright (`playwright-core`, `channel: chrome`). **Sin mocks ni interceptación**: la UI habló con el backend real. |
| Backend | JAR `backend/target/gestion-0.0.1-SNAPSHOT.jar`, perfil `prod`, puerto 8092 (arrancado en esta auditoría; estaba caído). Contiene `V17__widen_inventory_movement_type.sql` idéntico byte a byte al del árbol y `SaleStockService` compilado después de la última edición. |
| Base de datos | `mongui_flow`, PostgreSQL 5433, 17 migraciones aplicadas (`Schema "public" is up to date`). |
| No tocado | PostgreSQL 5432, frontend 4202, backend 8082. Ninguna base se borró, recreó ni restauró. |
| Secretos | Leídos solo como variables de entorno del proceso; no se registraron en logs, evidencias ni este informe. QR y PIN existentes no se regeneraron ni rotaron. |

Evidencia previa reutilizada (no repetida): `Documents/mongui-qa-evidencia-2026-12-07/` (validación API del 7-dic: 58 de 58 OK, incluye cancelaciones, reposición, pagos duplicados, concurrencia de cobro, arqueo, informes, respaldo/restauración, `mvnw verify` verde con 679 pruebas) y la observación de Engram #51.
Evidencia nueva: `Documents/mongui-qa-evidencia-2026-12-08/` (`evidence-e2e-navegador.log`, capturas, build y Vitest). Los PIN impresos de mesa están enmascarados en esa copia.

## 2. Inventario de módulos (código de la rama)

Autenticación · Usuarios y roles · Menú (categorías y productos, recetas) · Mesas, QR y PIN · Inventario (artículos, movimientos, presentaciones) · Cuentas y comandas (mesero) · Cocina (tablero y SSE) · Cancelación de platos · Solicitud de pago · Pagos y comprobante · Caja (apertura, movimientos, arqueo, cierre, historial) · Informes (+CSV) · Pedidos (supervisión admin) · Proveedores y compras · Costos y margen · Configuración del restaurante · Dashboard.
**No existe un módulo de "gastos"**: los egresos se registran como movimientos de caja (cubierto en Caja).

## 3. Matriz de cobertura

Leyenda: **N** = navegador real (esta auditoría), **A** = API (esta auditoría), **P** = evidencia API previa del 7-dic, **—** = no ejecutado.

| Módulo | Función | Rol | API | Navegador | Resultado |
|---|---|---|---|---|---|
| Auth | Login, clave incorrecta (mensaje genérico), bloqueo tras 5 fallos, logout + Atrás | todos | A, P | N | APROBADO |
| Usuarios | Crear 4 usuarios de prueba (UI), guardas de ruta por rol | ADMIN | A | N | APROBADO |
| Permisos | Matriz 28 endpoints × 4 roles + sin token (140 comprobaciones) | todos | A | N (guardas UI) | APROBADO, 0 desviaciones |
| Menú | Consulta de carta por mesero/admin; alta/edición de productos | ADMIN/WAITER | P | N solo consulta | PARCIAL |
| Mesas/QR/PIN | Identificar por PIN impreso (válido tras reinicio), PIN errado genérico | WAITER | P | N | APROBADO (PIN). QR por cámara y regeneración: BLOQUEADO |
| Inventario | Entrada, salida excesiva rechazada, ajuste, historial; libro = saldo | ADMIN | P | N | APROBADO |
| Comandas | Abrir cuenta, carrito con nota, enviar, descuento de stock | WAITER | P | N | APROBADO |
| Cocina | Tablero sin precios, observación resaltada, Iniciar→Listo, alerta al mesero | KITCHEN | P | N | APROBADO |
| Entrega | Entrega por mesero responsable; el otro mesero es rechazado y no ve el plato | WAITER | P | N | APROBADO |
| Cancelaciones | Reglas por estado y reposición | WAITER/ADMIN | P | **no existe pantalla** | **FALLIDO (H-01)** |
| Solicitud de pago | Cierre con confirmación, bloquea nuevas comandas | WAITER | P | N | APROBADO |
| Pagos | Efectivo con cambio, mixto efectivo+Nequi, referencia obligatoria, suma ≠ total y recibido < monto bloqueados, doble clic = 1 pago, cobro con caja cerrada rechazado | CASHIER | P | N | APROBADO |
| Comprobante | Consulta del recibo (total, medios, referencia, cambio) | CASHIER | P | N | APROBADO (impresión 80 mm: BLOQUEADO) |
| Caja | Apertura (ADMIN), ingreso/egreso, egreso > esperado rechazado, doble clic = 1 movimiento, cierre sin conteo bloqueado, diferencia −5.000 con cierre, cobro tras cierre rechazado | ADMIN/CASHIER | P | N | APROBADO |
| Informes | Totales y medios = cobros en BD; CSV con BOM UTF-8 | ADMIN | P | N | APROBADO |
| Compras/Proveedores | Borrador, recepción, doble recepción | ADMIN | P | — | PARCIAL (solo API previa) |
| Costos | Costo estimado y margen | ADMIN | P | — | PARCIAL (solo API previa) |
| Configuración | Perfil del restaurante en recibos | ADMIN | P | solo indirecto (recibo) | PARCIAL |
| Dashboard / Pedidos admin | Carga del dashboard; supervisión de pedidos | ADMIN | — | dashboard cargado; pedidos no | PARCIAL |

## 4. Flujos E2E ejecutados desde el navegador (sin mocks)

1. **Admin:** login → crear 4 usuarios → abrir caja con base 100.000 → movimientos de caja (incl. rechazos) → arqueo con diferencia y cierre → inventario (entrada/salida/ajuste/historial) → informes y descarga CSV.
2. **Mesero A (móvil 390 px):** login → identificar mesa 1 por PIN → abrir cuenta → 3 productos con observación → enviar comanda → recibir plato listo → entregar → solicitar cierre.
3. **Cocina:** login → ver comanda sin precios → Iniciar → Listo.
4. **Mesero B:** no ve los platos listos de A y no puede operar su cuenta.
5. **Cajero:** login → intento de cobro con caja cerrada (rechazado) → [admin abre caja] → validaciones de cobro → pago mixto con cambio 10.000 → resultado → comprobante → "Mi actividad" → nuevo intento con caja cerrada (rechazado).
6. **Concurrencia (2 pestañas, stock 21):** dos envíos simultáneos de 15 gaseosas → una aceptada, otra rechazada ("faltan 9"), saldo final 6, nunca negativo.
7. **Persistencia:** el backend 8092 se reinició; datos intactos, migraciones sin cambios, PIN impresos siguen válidos, login funciona.

Verificación en BD tras los flujos: libro de movimientos = existencias (Pollo, Papa, Gaseosa, diferencia 0); un solo pago por cuenta; pago = suma de líneas; ninguna cuenta cerrada sin pago; ninguna cuenta con pago sin cerrar; caja cerrada con diferencia −5.000 registrada.

## 5. Resultados de pruebas

| Concepto | Resultado |
|---|---|
| Comprobaciones nuevas (navegador + API) | **67 ejecutadas** en `evidence-e2e-navegador.log` (69 líneas; 2 son marcadores informativos): **63 aprobadas, 4 fallidas, 0 bloqueadas** |
| Las 4 fallidas | Defectos **del guion de prueba**, no del producto: K02 (regex sensible a mayúsculas, el tablero muestra "MESA 1"), W11 (consecuencia de K02), K03b (el doble clic con 15 ms pulsó "Iniciar" y luego "Listo", que ocupa el mismo botón; con 5 ms solo se envía 1 PATCH `PENDING→IN_PREPARATION`), I03 (testid equivocado: el mensaje "Existencia insuficiente. Hay 12 y se piden 100." sí aparece). Se repitieron y la condición se cumple. La repetición de I03 se hizo en una consulta manual que no quedó en el log |
| Funciones no ejecutables | Ver sección 9 (bloqueadas) |
| Vitest frontend (esta ejecución) | 588 de 588 aprobadas, 57 archivos |
| Compilación de producción Angular (esta ejecución) | OK. Aviso: `shell.scss` excede su presupuesto en 2,43 kB |
| Backend `mvnw verify` | **No se re-ejecutó**: exige `DB_TEST_URL` y haría `flyway clean` + `TRUNCATE` de la base apuntada; no se apuntó a `mongui_flow`. Se cita el log del 7-dic: 679 pruebas, 0 fallos, BUILD SUCCESS |
| Validación API previa (7-dic) | 58 de 58 OK |

## 6. Hallazgos

### Defectos comprobados

**H-01 · ALTO · Cancelación de platos sin interfaz**
- Módulo: Cuentas/Comandas, Pedidos.
- Pasos: entrar como WAITER o ADMIN, abrir una cuenta con un plato `PENDING` y buscar cómo cancelarlo; revisar el frontend (`grep -i cancel` en `features/accounts`, `features/orders`, `core`).
- Esperado: acción "Cancelar plato" para el mesero responsable (`PENDING`) y el admin (`PENDING`/`IN_PREPARATION`/`READY`), según `docs/02` (FA-01) y `docs/04` (flujo W10).
- Observado: ninguna pantalla llama a `POST /api/v1/items/{id}/cancel`; el único "Cancelar" de la cuenta cierra el diálogo de confirmación. El backend sí implementa y protege la regla (probada por API el 7-dic).
- Evidencia: búsqueda en el código; `docs/23` indica "Vitest `account-page.spec.ts` (acciones de cancelar)", pero esa spec solo prueba que los cancelados no se imprimen.
- Impacto: un plato mal tomado o pedido por error no se puede anular desde la aplicación; el stock ya descontado no se repone y la cuenta incluye el plato.
- Recomendación: añadir la acción a `/cuentas/:id` y a `/pedidos` con su manejo de `REQUIRES_APPROVAL`, y una prueba E2E sin mocks.

**H-02 · ALTO · Corrección D1 sin confirmar en Git**
- Módulo: Inventario / entrega.
- Pasos: `git status` en la rama.
- Esperado: la migración V17 y el cambio en `SaleStockService` estén versionados antes de construir el artefacto de producción.
- Observado: `V17__widen_inventory_movement_type.sql`, `ItemCancelStockIntegrationTest` y los cambios de `SaleStockService`/`InventoryMovement` están sin confirmar (12 entradas en `git status`).
- Impacto: un build desde `HEAD` reintroduce el defecto D1 (cancelar un plato `PENDING` con stock controlado falla con "El inventario de este plato ya se registró").
- Recomendación: confirmar el cambio por el flujo normal (decisión del propietario) y reconstruir desde `HEAD`.

**H-03 · MEDIO · Poca trazabilidad operativa en logs**
- Esperado: evidencia suficiente para diagnosticar (cobros, cierres de caja, cancelaciones, inicios de sesión).
- Observado: 27 líneas INFO por arranque, y `log.*` solo en 5 clases y 8 llamadas (bloqueo de login, errores globales, purga de idempotencia, límite de intentos, primer admin). No hay registro de cobros, aperturas/cierres de caja, cancelaciones ni logins correctos.
- Impacto: ante un reclamo ("se cobró dos veces", "cuadre de caja") solo queda la base de datos.
- Recomendación: registrar eventos de negocio (usuario, cuenta, importe) sin datos sensibles.

**H-04 · BAJO · El bloqueo de login vive en memoria**
- Pasos: 5 fallos con `aud_mesero2` (bloqueado, el log lo confirma); reiniciar el backend; iniciar sesión con la clave correcta.
- Esperado: bloqueo vigente 15 min. Observado: HTTP 200 tras el reinicio.
- Impacto: bajo; el límite de nginx (10 intentos/min en `/auth/login`) lo compensa si se instala tal como está en `deploy/`.

**H-05 · BAJO · Diecinueve columnas de FK sin índice**
- `inventory_movement.user_id/supplier_id`, `command.sent_by`, `command_item.product_id/cancelled_by`, `notification.*`, `payment.cashier_id`, `payment_line.method_code`, columnas de usuario en caja/compras/perfil, `purchase_line.presentation_id`. Con el volumen de un restaurante no afecta; `payment.cashier_id` alimenta "Mi actividad" y conviene indexarla.

**H-06 · BAJO · Documentación desactualizada**
- `docs/21` afirma que V1–V17 "nunca se han ejecutado contra un PostgreSQL" (ya se validaron el 7-dic); `docs/22` (Fase 4B no iniciada) y `docs/23` §8.3 (cancelar `IN_PREPARATION` repone) contradicen el comportamiento real (descuento automático activo; la cancelación en preparación/lista no repone por diseño D2). `docs/23` cita pruebas de "cancelar" inexistentes (ver H-01).

**H-07 · BAJO · Ruido de compilación y logs**
- Presupuesto de `shell.scss` excedido; aviso `HV000271` (`@Valid` sobre `List`) en cada arranque.

### Recomendaciones y decisiones de negocio (no son defectos comprobados)

- **R-01 (negocio):** el mesero puede solicitar el cobro con platos sin entregar y el cajero queda bloqueado (`UNDELIVERED_ITEMS`) sin poder resolverlo; decidir si debe impedirse al solicitar. Comprobado por API el 7-dic; no repetido en navegador.
- **R-02:** JWT de 10 h sin revocación individual (la lectura del estado activo del usuario ocurre en cada petición según el diseño; no se probó en esta ronda la desactivación con token vigente).
- **R-03:** `deploy/nginx.conf.example` no define cabeceras de seguridad (HSTS, etc.) ni compresión. El backend envía `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y `Cache-Control: no-store`.
- **R-04:** `backup.sh` no se ejecuta solo antes de actualizar y no copia fuera de la máquina; el rollback depende de restaurar el `.dump` previo (sección 9 de `docs/22`).
- **R-05:** no se ejecutó análisis de vulnerabilidades de dependencias (npm/Maven).

## 7. Estado de seguridad

| Control | Resultado |
|---|---|
| Autorización por rol | 140 comprobaciones HTTP, 0 desviaciones; sin token → 401; guardas de Angular redirigen en todas las rutas ajenas probadas (11 con mesero, 9 con cajero, 7 con cocina) |
| JWT | Firma alterada → 401; `alg=none` → 401; claims `iss, sub, role, exp, iat, username`; duración 10 h; secreto exige ≥ 32 bytes (`JwtProperties`) |
| CORS | Origen ajeno no recibe `Access-Control-Allow-Origin`; no hay configuración CORS (diseño de mismo origen vía nginx) |
| Login | Mensaje genérico; bloqueo temporal tras 5 fallos (15 min, en memoria, H-04) |
| Errores | `include-stacktrace: never`, `include-message: never`; respuestas ProblemDetail sin trazas |
| Secretos | Perfil `prod` sin valores por defecto (la app no arranca sin `DB_*`, `JWT_SECRET`, `TABLE_SECRET`); `backend/.env` ignorado por Git; ningún secreto versionado; los logs de esta ejecución no contienen tokens ni claves |
| Canal SSE | `/api/v1/stream` sin token → 401 |
| HTTPS/HSTS | No verificable (no hay nginx en el entorno), ver sección 9 |

## 8. Estado de base de datos e infraestructura

| Aspecto | Estado |
|---|---|
| Migraciones | 17 aplicadas con éxito en `mongui_flow`; `ddl-auto: validate` arranca limpio. Desde base vacía: `mvnw verify` del 7-dic (clean+migrate sobre base `_test`). Actualización V16→V17 en instalación existente: validada el 7-dic (`app-con-v17.log`) y reconfirmada hoy (estado "up to date") |
| Integridad | 42 FK; 0 inconsistencias en las verificaciones de cuentas, pagos, caja e inventario |
| Rol de aplicación | `mongui_val`: sin superusuario, sin `CREATEDB`/`CREATEROLE`; ejecuta Flyway con éxito (tiene permisos DDL) |
| Índices | 77 índices; ver H-05 |
| Perfil prod | Escucha solo en `127.0.0.1`, `forward-headers-strategy: native`, logs a stdout (systemd/journald), `clean-disabled: true` |
| Salud | `GET /api/v1/health` público → `{"status":"UP","db":"UP"}`; no hay actuator |
| Instalación/actualización/rollback | Documentadas en `docs/22` (servicio systemd, nginx con límite de login, respaldo diario sugerido, rollback por restauración). No ejecutadas en esta auditoría; respaldo/restauración validados el 7-dic |

## 9. Pruebas bloqueadas o no ejecutadas

- Lectura de QR con cámara y HTTPS en dispositivo real; regeneración de QR/PIN (prohibida por las condiciones de esta ronda).
- Impresión física (comanda, recibo 80 mm, hoja QR A4).
- nginx/HTTPS reales, certificado, cabeceras.
- Navegador: alta/edición de categorías y productos, compras, costos, configuración del restaurante, supervisión de pedidos del admin.
- Responsive: solo mesero a 390 px en esta ronda (la suite con mocks cubre 360/390/768/1280, pero sin backend).
- Reconexión SSE tras minutos con `Last-Event-ID`.
- Desactivar un usuario con token vigente (PE-10/PE-11).
- Escaneo de dependencias.

## 10. Riesgos pendientes

1. H-01 y H-02 abiertos.
2. Cobertura de navegador real de compras, costos, configuración y menú inexistente (solo API previa o mocks).
3. Sin pruebas de integración automáticas ejecutadas contra PostgreSQL en esta ronda (se apoya en el log del 7-dic).
4. Hardware (impresora, cámara) sin validar.

## 11. Recomendaciones de corrección (para aprobar antes de actuar)

1. Confirmar V17 + D1 en Git (H-02). Un commit pequeño, con su prueba.
2. Implementar la cancelación en la interfaz (H-01) con E2E sin mocks.
3. Registrar eventos de negocio en logs (H-03).
4. Decidir R-01 (cobro con platos sin entregar).
5. Corregir `docs/21–23` (H-06) e indexar `payment.cashier_id` (H-05) en una migración posterior.
6. Repetir esta auditoría sobre los puntos corregidos y completar la sección 9.

## 12. Lista de aceptación manual para el propietario

- [ ] Con la impresora real: comanda sin precios, recibo 80 mm con nombre/dirección/teléfono, hoja QR legible.
- [ ] Escanear el QR de una mesa desde el teléfono con HTTPS; probar PIN de respaldo.
- [ ] Cancelar un plato mal tomado como mesero (pendiente) y como admin (en preparación) con la acción disponible desde H-01, y comprobar el inventario.
- [ ] Un día de piloto: apertura de caja, 5 cuentas reales (efectivo, Nequi, mixto), arqueo contra el dinero físico.
- [ ] Revisar informes del día contra los recibos.
- [ ] Comprobar respaldo diario programado, copia fuera del equipo y una restauración de prueba.
- [ ] Revisar con el equipo la regla "solicitar cobro con platos sin entregar".
- [ ] Imprimir en papel el QR vigente de la mesa 1 (`qr_version = 3`) y reemplazar el anterior (ver 16.2).
- [ ] Reconstruir el JAR y reiniciar el backend desde el commit vigente antes del piloto (ver 16.7).

## 13. Decisión final

**NO APTO PARA PRODUCCIÓN** (bloqueadores corregibles).

Motivo: el flujo central (mesa → comanda → cocina → entrega → cobro → caja → informes) funcionó de punta a punta en navegador real, sin inconsistencias entre módulos y con permisos sin desviaciones. Aun así hay dos hallazgos ALTOS que impiden salir: un flujo esencial (cancelar un plato) no tiene interfaz (H-01) y la corrección D1 no está versionada (H-02), por lo que un despliegue desde `HEAD` la reintroduce. Con ambos corregidos y vueltos a probar, la decisión pasaría a **APTO CON OBSERVACIONES**, sujeta a la sección 9 y a la aceptación del propietario (sección 12).

---

## 14. Seguimiento de correcciones H-01 y H-02 (2026-12-08)

Las secciones 1 a 13 describen el estado **antes** de las correcciones y no se modificaron. La decisión final de la sección 13 **sigue vigente** hasta que H-01 se revise, se confirme y se vuelvan a probar los pendientes: este seguimiento no declara el sistema apto para producción.

### 14.1 Estado de los hallazgos

| Hallazgo | Estado anterior | Estado actual |
|---|---|---|
| H-02 Corrección D1 sin confirmar | ALTO, sin versionar | **Corregido y confirmado** en el commit `4c8bafb63762f6ce83b61483089532f6d3d2fc91` |
| H-01 Cancelación de platos sin interfaz | ALTO | **Corregido y confirmado** en el commit `9c4471c2773540955c05f45aa3bf95e23cc5c1e7` (`feat(accounts): add dish cancellation UI`) |

### 14.2 H-02: commit `4c8bafb` — `fix(inventory): correct pending dish stock cancellation`

Archivos incluidos (5, +285 −4):

- `backend/src/main/resources/db/migration/V17__widen_inventory_movement_type.sql` (`inventory_movement.type` → `varchar(16)`)
- `backend/src/main/java/co/mongui/gestion/inventory/domain/InventoryMovement.java` (longitud de columna)
- `backend/src/main/java/co/mongui/gestion/inventory/application/SaleStockService.java` (solo la clave única `uq_movement_command_item_item_type` se informa como "ya registrado"; cualquier otro error de integridad se propaga con su causa real)
- `backend/src/test/java/co/mongui/gestion/inventory/application/SaleStockServiceTest.java`
- `backend/src/test/java/co/mongui/gestion/accounts/api/ItemCancelStockIntegrationTest.java`

Las migraciones V1 a V16 no se tocaron. El JAR de `backend/target` contiene un V17 idéntico al del commit.

Pruebas (base aislada `mongui_val_test`, PostgreSQL 5433 17.12, creada para esta ronda con propietario `mongui_val`; la guarda exige nombre `*_test`; `flyway clean` y la migración corrieron solo sobre ella; `mongui_flow` no se tocó):

| Prueba | Resultado |
|---|---|
| `ItemCancelStockIntegrationTest` (integración PostgreSQL, V1–V17) | 5 de 5 |
| `SaleStockServiceTest` | 16 de 16 |
| `TestDatabaseGuardTest` | 5 de 5 |
| `TestDatabaseIsolationIntegrationTest` | 1 de 1 |
| Total | 27, 0 fallos, BUILD SUCCESS |

**No se ejecutó `mvnw verify` completo** en esta ronda (solo las clases anteriores). El último `verify` completo documentado es el del 7-dic (679 pruebas).

Cambio independiente **no incluido**: `InventoryIntegrationTest.java` sigue modificado y sin confirmar. Su expectativa anterior (HTTP 400 para `SALE` y `SALE_REVERSAL`) no coincide con el comportamiento actual (HTTP 422: son tipos válidos del enum que el servicio rechaza para movimientos manuales); el cambio corrige la prueba, no el código. Mientras no se confirme, esa prueba de integración falla en `HEAD` cuando se ejecuta con base.

### 14.3 H-01: cancelación de platos en la interfaz (commit `9c4471c`)

Archivos (todos bajo `frontend/src/app/features/`, 10 archivos, +367 −6):

- `accounts/cancel-item-dialog.ts` y `.html` (nuevos): confirmación que nombra el plato y la mesa, "Volver" / "Sí, cancelar plato", bloquea el doble envío y se queda abierta ante un error.
- `accounts/accounts.service.ts` (`cancelItem`), `accounts/accounts.model.ts` (`CancelledItem`, `CancelTarget`, `ADMIN_CANCELLABLE`).
- `accounts/account-page.ts` y `.html`: botón "Cancelar plato" por plato en `/cuentas/:id`.
- `orders/orders-page.ts` y `.html`: la misma acción en `/pedidos` (solo ADMIN).
- `accounts/account-page.spec.ts`, `orders/orders-page.spec.ts`: pruebas nuevas.

Reglas (la UI solo decide si muestra la acción; el backend es la autoridad): cuenta `OPEN` siempre; WAITER solo plato `PENDING` de su propia cuenta; ADMIN `PENDING`, `IN_PREPARATION` o `READY`; CASHIER y KITCHEN nunca; `DELIVERED`/`CANCELLED` nunca. `REQUIRES_APPROVAL` muestra "Este plato ya salió de pendiente: solo un administrador puede cancelarlo."; otros errores muestran el mensaje del servidor. Tras cancelar se recarga la cuenta. No se modificó ninguna regla de negocio ni la política D2.

Pruebas frontend: Vitest 605 de 605 (57 archivos; antes 588; el agente observó 7 fallos en rojo antes de implementar); compilación de producción Angular OK (solo el aviso previo de presupuesto de `shell.scss`).

### 14.4 Evidencia E2E sin mocks (Chrome real: 4203 → 8092 → PostgreSQL 5433, base `mongui_flow`)

Backend 8092: el mismo JAR, sin reiniciar. Datos de prueba identificables (notas `AUD-A`, `AUD-B`, `AUD-C`, `AUD-D`; cuentas 35 y 36). Registro: `Documents/mongui-qa-evidencia-2026-12-08/evidence-h01-cancelacion-e2e.log` (30 líneas: 29 OK; 1 intento fallido de guion en M06, repetido como M06b OK).

| Caso | Resultado |
|---|---|
| Mesero ve el botón solo en platos `PENDING` propios (A, D, C) y no en el plato listo (B) | OK |
| Diálogo nombra "Papas fritas ×1 de la Mesa 1"; "Volver" no cancela | OK |
| Mesero cancela A (`PENDING`): "Cancelado", total $49.000→$41.000, 1 `SALE_REVERSAL`, Papa +150 | OK |
| Recarga: sigue cancelado, sin botón, total persiste | OK |
| Repetir la cancelación por API: 403 `TRANSITION_NOT_ALLOWED`, sin 2.º `SALE_REVERSAL` | OK |
| Doble clic al confirmar D: 1 petición POST, 1 `SALE_REVERSAL` | OK |
| `REQUIRES_APPROVAL`: cocina inicia C con el diálogo abierto; el mesero confirma → mensaje; C sigue `IN_PREPARATION` sin reposición | OK |
| API: mesero B → 403 `NOT_RESPONSIBLE`; cajero y cocina → 403; mesero sobre plato en preparación → 409 `REQUIRES_APPROVAL` | OK |
| Mesero B no ve el botón en cuenta ajena; cajero y cocina son redirigidos de `/cuentas/:id` y `/pedidos` | OK |
| Admin cancela C (`IN_PREPARATION`) y B (`READY`) desde `/cuentas/35`: cancelados, **sin reposición (D2)**, stock sin cambios | OK |
| Admin cancela desde `/pedidos` un plato en preparación (cuenta 36): sin reposición; total de la comanda $0 | OK |
| Admin cancela desde `/pedidos` la bebida directa lista (Gaseosa ×15): 1 `SALE_REVERSAL`, Gaseosa 12→27 | OK |
| Admin: sin botón en platos ya cancelados | OK |
| Libro de movimientos = existencias (0 descuadres) | OK |

Inventario (BD) en cada paso: inicial Pollo 8500 / Papa 18550 / Gaseosa 12 → tras enviar 4 platos 8200 / 17900 / 12 → tras cancelar A y D (mesero) 8200 / 18200 / 12 → tras cancelar C y B y el plato de la cuenta 36 (admin, D2) 8200 / 18200 / 12 → tras cancelar la bebida lista 8200 / 18200 / 27.

### 14.5 Hallazgos que continúan abiertos

H-03 (logs de negocio), H-04 (bloqueo de login en memoria), H-05 (índices de FK), H-06 (documentación `docs/21–23` desactualizada; ver también que `docs/23` cita pruebas de "cancelar" que ahora sí existen, pero su texto sigue sin actualizarse), H-07 (avisos de compilación), la decisión de negocio R-01 y los bloqueos de la sección 9 (cámara/HTTPS, impresión, nginx, módulos sin navegador real, responsive con backend real). La acción de cancelar no se probó visualmente en 360/768/1280 px con backend real. *Actualización:* la prueba visual de cancelar se hizo en 14.6, los módulos sin navegador real se cubrieron en la sección 15 y H-08/H-09 se corrigieron en la sección 16.

### 14.6 Revisión responsive de H-01 y cierre (Chrome real, sin mocks)

Con datos de prueba nuevos (`AUD-R1`, `AUD-R2`, cuenta 35) y sin cancelaciones adicionales. Evidencia: `Documents/mongui-qa-evidencia-2026-12-08/resp-*.png` y las líneas `R00`–`R07` de `evidence-e2e-navegador.log`.

| Viewport | Verificación | Resultado |
|---|---|---|
| 390 px (mesero, táctil) | Botón "Cancelar plato" 266×44 px, sin desborde horizontal; diálogo a pantalla completa con botones "Volver" y "Sí, cancelar plato" de 175×44 px dentro de la ventana; "Volver" no cancela; mensaje `REQUIRES_APPROVAL` completo y sin desborde | OK |
| 768 px (admin, táctil) | `/cuentas/35` y `/pedidos`: botón y diálogo sin desborde, botones 44 px de alto | OK |
| 1280 px (admin) | Igual | OK |

Cierre:

- Segundo commit `9c4471c2773540955c05f45aa3bf95e23cc5c1e7`, 10 archivos (+367 −6), solo `frontend/src/app/features/accounts` y `orders`.
- `InventoryIntegrationTest.java` sigue modificado y **sin confirmar** como pendiente independiente (alinear HTTP 400 con 422 y validarlo sobre `mongui_val_test`).
- Worktree del subagente retirado con `git worktree remove` (sus 10 archivos eran idénticos al commit); el `node_modules` principal quedó intacto. La rama `worktree-agent-a822bea4e5221b559` existía en ese momento (sin commits propios); se eliminó después con `git branch -d` (ver 16.7).
- **La decisión de la sección 13 se mantiene: NO APTO PARA PRODUCCIÓN** hasta completar las observaciones abiertas (14.5) y la aceptación manual del propietario (sección 12).

## 15. Cobertura funcional de nueve módulos del menú administrativo (2026-12-08)

Alcance: validación **solo de prueba**, desde la interfaz real (Chrome, Playwright sin mocks: frontend 4203 → backend 8092 → PostgreSQL 5433, base `mongui_flow`). No se corrigió ningún defecto, no hubo commits ni reinicios de servicios. Evidencia: `Documents/mongui-qa-evidencia-2026-12-08/` (`evidence-9-modulos-completo.log`, `guiones-9-modulos/`, `resp9-*.png`, `config-valores-iniciales.txt`, `mesas-acceso-qr-pin-1280.png`).

### 15.1 Cobertura por módulo

Leyenda: **Completo** = funciones validadas de punta a punta en navegador; **Parcial** = hay funciones sin probar (ver 15.4).

| Módulo | Cobertura | Funciones probadas en el navegador | Persistencia | Rol autorizado / denegado | Responsive 390/768/1280 |
|---|---|---|---|---|---|
| Dashboard `/dashboard` | **Parcial** | Tarjetas (recaudado, ticket promedio, cuentas, por cobrar, mesas, caja, cocina, inventario) = SQL, antes y después de operaciones nuevas | n/a (solo lectura) | ADMIN / otros roles redirigidos | OK |
| Pedidos `/pedidos` | **Completo** | Listado, detalle, mesa y cuenta, estados, filtros, rango inválido, vacío, platos cancelados, totales por comanda sin cancelados, refresco con comanda nueva de mesero y avance de cocina | Recarga OK | ADMIN / otros 403-redirección | OK |
| Historial de caja `/arqueo/historial` | **Completo** | 2 turnos = BD (base, efectivo, entradas, salidas, esperado, contado, diferencia, responsable), detalle de movimientos, filtros, vacío, rango inválido, solo lectura (PUT/PATCH/DELETE → 405) | Recarga OK | ADMIN / otros redirigidos, API 403 | OK |
| Menú `/menu` | **Completo** | Categorías (crear, duplicada, editar, desactivar/activar, eliminar vacía), productos (crear, validaciones de precio, editar, activar/desactivar), receta, carta del mesero, precio histórico intacto | BD verificada | ADMIN / otros redirigidos, API 403 | OK |
| Mesas `/mesas`, `/mesas/hoja-qr` | **Parcial** | Listado, alta y validaciones, duplicado, edición, activar/desactivar, acceso QR/PIN, hoja QR (una tarjeta por mesa activa, QR distintos), identificación por PIN, bloqueo tras 5 fallos | BD verificada | ADMIN / mesero sin controles de gestión, API 403 | OK |
| Compras `/compras` | **Completo*** | Borrador, validaciones, proveedor, línea en kg, edición, línea duplicada rechazada, recepción (+3000 g y 1 movimiento `ENTRY`), doble recepción rechazada, cancelar borrador, filtros | BD verificada | ADMIN | OK |
| Proveedores `/proveedores` | **Completo** | Alta, validaciones (nombre, correo, teléfono), duplicados, búsqueda por nombre/NIT, filtro de estado, edición, activar/desactivar, relación con compras | Recarga OK | ADMIN | OK |
| Costos `/costos` | **Completo** | Costo, margen y % de 3 productos con receta = cálculo propio, recálculo al cambiar la receta, detalle por ingrediente, filtros por estado, productos sin costo marcados "Incompleto" | n/a | ADMIN | OK |
| Configuración `/configuracion` | **Completo*** | Validaciones (nombre vacío/80, correo, teléfono, pie/160), guardado, recarga, vista previa y recibo real del cajero con datos nuevos | Recarga OK; **valores originales restaurados y verificados en BD** | ADMIN / otros redirigidos, PUT 403 | OK |

\* Excepciones en 15.4 (presentaciones en compras; carga de logo).

### 15.2 Conteos de ejecución

Las 158 comprobaciones finales aprobadas se repartieron así: Pedidos 13, Historial 11, Menú 23, Proveedores 8, Inventario (alta de artículo) 2, Compras 15, Costos 10, Configuración 10, Mesas 15, responsive 33 (11 rutas × 3 viewports), integridad cruzada 18, más la comprobación del Dashboard (D07).
El log bruto contiene además 25 líneas `FALLA`: **24 fueron errores de mis guiones** (regex, selectores, rutas de API inventadas, parseo de decimales `$ 1.000,00`, formulario colapsado tomado como abierto, una receta con línea extra vacía) y se volvieron a ejecutar corregidas con resultado OK; **1 es un defecto real (H-08)**. Bloqueadas por reglas del encargo o por el entorno: 5 (15.4).

### 15.3 Hallazgos nuevos

| ID | Severidad | Hallazgo |
|---|---|---|
| H-08 | **MEDIO** | `/mesas`: se puede **desactivar una mesa con cuenta abierta** (mesa 1, cuenta OPEN). No hay bloqueo ni aviso; la cuenta sigue abierta y la mesa queda fuera del salón hasta reactivarla. **Corregido en `62bf451` (sección 16).** |
| H-09 | **MEDIO** | Cada desactivar/activar de una mesa **incrementa `qr_version`**, lo que invalida el QR impreso anterior. No se advierte al administrador en la interfaz. **Corregido en `62bf451` (sección 16).** |
| O-01 | BAJO | Dashboard: "Cuentas abiertas 2 · 1 esperan cobro" es ambiguo (2 es solo OPEN; la cuenta por cobrar se cuenta aparte). |
| O-02 | BAJO | Historial de caja y Compras no ofrecen exportar ni imprimir (función ausente, no defecto). |

**Incidente de la propia validación (declarado):** al probar H-08 desactivé y reactivé la **mesa 1** (preexistente). Por H-09 su `qr_version` pasó de 1 a 3. El QR/PIN no se regeneró desde la interfaz (`pin_version` sigue en 1), pero un QR impreso con la versión 1 ya no serviría. No se revirtió porque exigiría un `UPDATE` directo no autorizado. Requería decisión del propietario. **Resuelto:** se usa el QR actual (versión 3) y se reimprime desde la interfaz; ver 16.2.

### 15.4 No probado, bloqueado o inexistente en la interfaz

- **Bloqueado:** error de carga del Dashboard y del resto de pantallas (exige cortar el backend o interceptar HTTP, ambos prohibidos); estado vacío del Dashboard (exigiría borrar datos); cámara física para leer QR (aceptación manual); impresión física de la hoja QR; carga/borrado del logo en Configuración (no se subió archivo).
- **No probado:** presentaciones de artículos en compras (solo se usó la unidad base y kg); abrir cuenta desde una mesa identificada por PIN (no se quiso crear cuentas nuevas en mesas de prueba).
- **No existe en la UI:** eliminar productos, proveedores ni mesas (solo desactivar); anular o revertir una compra ya recibida; exportar/imprimir el historial de caja.

### 15.5 Integridad cruzada (SQL sobre `mongui_flow`, 18 verificaciones, 0 inconsistencias)

Recetas ↔ productos y artículos; productos en modo receta sin líneas; compras ↔ proveedor; total de compra = suma de líneas; compra recibida ↔ movimientos `ENTRY` (cantidad base igual); borradores y canceladas sin movimientos; existencias = libro de movimientos (todos los artículos); pagos = platos no cancelados; pagos = suma de líneas; una sola cuenta cerrada por pago; sin pagos duplicados; historial de caja con aritmética coherente; pagos ↔ turno de caja; una sola caja abierta; cuentas abiertas ↔ mesas activas; precio histórico intacto tras editar un producto; sin productos duplicados activos; informe de ventas (API) = pagos en BD (130.000).

### 15.6 Datos de prueba que quedan (no se borró nada)

Categoría `AUD Cat Uno B`; productos `AUD Plato Uno/Dos/Tres/Cuatro` y `AUD Bebida Uno`; proveedor `AUD Proveedor Uno`; artículo `AUD Ingrediente` (3000 g); compra 1 (recibida, `AUD-F-001`) y compra 2 (cancelada, `AUD-F-002`); mesas de prueba 90 y 91 (la 90 con PIN regenerado y bloqueada por intentos fallidos a propósito); comandas `AUD-N`, `AUD-H1`, `AUD-H2` en la cuenta 35. Cuentas 35 y 36 y datos `AUD-*` previos intactos.

### 15.7 Estado global de los 16 módulos del menú

Con esta sección, los 16 módulos tienen validación documentada: Cuentas, Caja, Arqueo, Cocina, Inventario, Informes y Usuarios (secciones 1–14), y los nueve anteriores. **La decisión de la sección 13 se mantiene: NO APTO PARA PRODUCCIÓN**, hasta resolver los hallazgos abiertos H-03…H-07 según corresponda (H-08 y H-09 ya están corregidos, sección 16) y completar la aceptación manual del propietario.

## 16. Commits de corrección y cierre de H-08 y H-09 (2026-12-08)

Autorizada por el propietario tras revisar la sección 15. Esta sección resume los tres commits de corrección de la rama `feat/fase-7-paridad-admin`, aplicados en este orden sobre `17f1f23`, y registra el cierre de H-08 y H-09.

### 16.1 Commits de corrección

| Hallazgo | Commit | Mensaje | Alcance |
|---|---|---|---|
| H-02 (D1, V17) | `4c8bafb63762f6ce83b61483089532f6d3d2fc91` | `fix(inventory): correct pending dish stock cancellation` | 5 archivos, +285 −4 (detalle en 14.2) |
| H-01 (cancelar platos en la UI) | `9c4471c2773540955c05f45aa3bf95e23cc5c1e7` | `feat(accounts): add dish cancellation UI` | 10 archivos, +367 −6 (detalle en 14.3) |
| H-08 y H-09 (mesas) | `62bf451509354144599334c1c69a23feb2d941fe` | `fix(tables): block deactivating occupied tables and warn about QR invalidation` | 11 archivos, +411 −22 (detalle en 16.3 a 16.5) |

Ninguna se publicó: no hubo push, PR, merge ni despliegue.

### 16.2 Incidente del QR de la mesa 1

Decisión del propietario: utilizar el QR actual (`qr_version = 3`) y reimprimirlo desde la interfaz. No se ejecutó `UPDATE` en PostgreSQL, no se volvió a la versión 1, no se regeneró el PIN y no se rotó el QR.

| Verificación | Resultado |
|---|---|
| `qr_version` / `pin_version` de la mesa 1 antes y después de consultar el acceso, abrir la hoja de QR y generar el PDF | `3` / `1` en ambos momentos; confirmado de nuevo en la revisión previa al commit |
| El QR mostrado en "QR y PIN" y el de la tarjeta de la hoja de QR | Idénticos |
| Contenido del QR | `MONGUI:MESA:1:*`; el mesero lo resuelve (HTTP 200) y devuelve la mesa 1 |
| Salida imprimible | `hoja-qr-reimpresion-mesa1.pdf` y `hoja-qr-1280.png` (hoja de todas las mesas activas) |

La impresión física **no se realizó**: queda para la aceptación manual.

### 16.3 H-08: no se puede desactivar una mesa con una cuenta abierta o en cobro

- **Backend** (`TableService.setActive`): al desactivar consulta `TableOccupancy`, que cuenta toda cuenta con estado distinto de `CLOSED`. **Quedan protegidas expresamente las dos situaciones: cuenta `OPEN` y cuenta `PAYMENT_REQUESTED` (en proceso de cobro).** Cada una tiene su prueba de integración (`occupiedTableCannotBeDeactivated` y `paymentRequestedTableCannotBeDeactivated`).
- **Rechazo:** HTTP **409** con código `TABLE_HAS_OPEN_ACCOUNT` y el mensaje definitivo: "No se puede desactivar la mesa: tiene una cuenta activa (abierta o en proceso de cobro). Cobra o cierra la cuenta primero." La comprobación ocurre antes de cambiar nada: no se altera `active`, `qr_version` ni `pin_version`, y la cuenta no se toca.
- **Concurrencia:** abrir una cuenta y desactivar una mesa toman el mismo bloqueo de fila de la mesa, por lo que se serializan. No hay una prueba de concurrencia que lo demuestre.
- **Interfaz** (nuevo `table-toggle-dialog`): con la lista al día, la mesa ocupada muestra el motivo ("Esta mesa tiene una cuenta activa (abierta o en proceso de cobro)…") y el botón de confirmar queda deshabilitado; con la lista desactualizada, el rechazo del servidor aparece dentro del diálogo en lugar de cerrarse.

### 16.4 H-09: advertencia por invalidación del QR

La rotación de `qr_version` se conserva, exactamente una vez por transición, sin modificar el PIN (`eachStateChangeBumpsQrOnce` y tres pruebas unitarias).

- Antes de **desactivar**: confirmación que advierte que el QR impreso dejará de funcionar y que el PIN no cambia.
- Antes de **reactivar**: advertencia de que se genera un QR nuevo que deberá imprimirse para reemplazar el anterior.
- Después de reactivar: se abre el acceso de la mesa con el **QR vigente** y un aviso de reimpresión con enlace a la hoja de QR. Consultar el acceso no incrementa ninguna versión.

### 16.5 Archivos del commit `62bf451`

- Backend: `tables/application/TableService.java`; pruebas `tables/api/TableIntegrationTest.java` (+4) y `tables/application/TableServiceTest.java` (nuevo, 5).
- Frontend (`features/tables/`): `tables-page.{ts,html,spec.ts}`, `table-access-dialog.{ts,html,scss}` y los nuevos `table-toggle-dialog.{ts,html}`.

Quedaron fuera del commit, sin tocar: `InventoryIntegrationTest.java`, `docs/21` a `docs/25` (este documento se confirma aparte), `backend/.env.example` y `backend/seed/`.

### 16.6 Pruebas

| Capa | Resultado |
|---|---|
| Backend unitarias (`TableServiceTest`) | **5/5** |
| Backend integración de mesas (`TableIntegrationTest`), solo `mongui_val_test`; antes de implementar, las nuevas fallaban | **30/30** |
| Backend suite completa, solo `mongui_val_test` | **688/688**, de la ejecución anterior al ajuste del texto del mensaje; no se repitió porque ninguna otra prueba usa ese texto |
| Frontend (`ng test`) | **609/609** (28 de mesas) |
| Build de producción Angular | OK; solo el aviso previo de presupuesto de `shell.scss` (H-07) |
| Chrome real sin mocks (4203 → 8092 → PostgreSQL 5433) | **13/13** tras corregir dos errores de mi guion |
| QR y PIN conservados | Mesa 1 en `qr_version = 3` y `pin_version = 1`; PIN de las mesas de prueba sin cambio; cuentas 35 y 36 siguen `OPEN` |

Tras el ajuste final del texto del mensaje se repitieron las 5 unitarias, las 30 de integración, el frontend (609/609) y el build.

**Alcance del E2E:** se ejecutó antes de ese ajuste de texto, con el mensaje anterior ("…tiene una cuenta abierta…") en servidor e interfaz. El texto definitivo está cubierto por las pruebas unitarias, de integración y de frontend, pero **no se volvió a comprobar en Chrome real**.

Casos E2E aprobados: desactivar una mesa libre con advertencia visible (1280 y 390 px) · cancelar sin cambios · confirmar (`qr_version` +1, PIN igual, persiste tras recargar) · QR anterior rechazado (404) · reactivar con aviso de QR nuevo y QR vigente distinto del anterior · QR vigente resuelve (200) · mesa con cuenta abierta: rechazo del servidor visible con la lista desactualizada, botón deshabilitado con la lista al día y API directa 409 sin cambios en mesa ni cuenta · mesero, cajero y cocina reciben 403 y no ven el control · mesa 1 sin cambios.

Bloqueado: ninguna prueba.

### 16.7 Operación y nota técnica

- **Backend 8092 con el JAR anterior (nota técnica):** el código fuente y el commit `62bf451` ya contienen el mensaje definitivo, pero el proceso backend 8092 **sigue ejecutando el JAR anterior**, compilado antes de ese ajuste de texto. Ese JAR sí contiene la protección H-08 (409 `TABLE_HAS_OPEN_ACCOUNT`), pero devuelve el mensaje previo. **El mensaje nuevo no está desplegado ni activo en ese servidor**; para activarlo hay que reconstruir el JAR y reiniciar el 8092 (decisión pendiente del propietario). El servidor de desarrollo 4203 recompila el frontend desde el árbol de trabajo, pero no se verificó en navegador el texto nuevo del diálogo.
- El 8092 se reinició **una vez, con autorización expresa**, para cargar el JAR con H-08 (copia del JAR anterior en el scratchpad; solo se detuvo el proceso de ese puerto; 5433, 4203, 5432, 4202 y 8082 no se tocaron). Mismas credenciales por variables de entorno y `TABLE_SECRET` igual, así que ningún QR ni PIN existente cambió por el reinicio.
- Rama `worktree-agent-a822bea4e5221b559` eliminada con `git branch -d`: sin worktree y sin commits exclusivos.
- Datos de prueba nuevos: mesas 95 y 96 (la 96 conserva una cuenta abierta del mesero de pruebas, necesaria para probar H-08; cerrarla exige abrir caja y cobrar; la 95 pasó por varios ciclos de activación). Los datos `AUD-*` previos y las cuentas 35 y 36 siguen intactos.

### 16.8 Pendientes reales

1. Aceptación manual del propietario (sección 12), incluida la **impresión física** del QR vigente de la mesa 1.
2. Reconstruir el JAR y reiniciar el backend desde el commit vigente para activar el mensaje definitivo y dejar un artefacto reproducible (ver 16.7).
3. Preparación operativa: HTTPS, nginx, impresora y cámara, respaldo y restauración (sección 9 y `docs/22`).
4. Hallazgos abiertos H-03 (logs de negocio), H-04 (bloqueo de login en memoria), H-05 (índices de FK), H-06 (documentación `docs/21` a `23` desactualizada) y H-07 (avisos de compilación); decisión de negocio R-01.
5. `InventoryIntegrationTest.java`: alinear la expectativa HTTP 400 con 422 y validarla sobre `mongui_val_test` (pendiente independiente).
6. Piloto de un día con caja real (sección 12).

**La decisión de la sección 13 se mantiene: NO APTO PARA PRODUCCIÓN** hasta completar la aceptación manual y resolver los riesgos restantes.
