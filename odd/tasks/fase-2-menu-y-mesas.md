# Fase 2: Menú y Mesas

Objetivo: categorías, productos (DISH/DIRECT), mesas, QR `MONGUI:MESA:`, PIN y pase de mesa, con interfaz responsive. Rama `feat/fase-2-menu-y-mesas` (sobre `3f74eed`). Estrategia de entrega: `ask-on-risk`, sin push. Runner: `./mvnw clean verify` (backend, con `DB_TEST_URL`), Vitest (`ng test`) y Playwright (4 viewports).

## Specs

- **S1** Menú, categorías: nombre obligatorio ≤40, único sin distinguir mayúsculas; descripción ≤120; activar/desactivar; borrar solo sin productos (`IN_USE`); orden por `position` movible arriba/abajo.
- **S2** Menú, productos: nombre obligatorio ≤60, único sin distinguir mayúsculas (`DUPLICATE`); precio entero COP >0; descripción ≤120; categoría obligatoria y activa; `kind` DISH o DIRECT; nunca se borran, solo "Retirar de la carta". "No implementar temporadas." Sin `track_stock` (es de inventario).
- **S3** Permisos del menú: ADMIN CRUD; WAITER, CASHIER y KITCHEN solo lectura. "La cocina debe recibir productos sin el campo precio en el DTO/respuesta, no simplemente ocultarlo en el frontend." "Los roles no administradores solo deben ver categorías y productos activos." "La administración debe poder consultar los elementos inactivos."
- **S4** Mesas: crear (número y capacidad enteros >0), editar capacidad, activar/desactivar. "Mantén unicidad de número entre mesas activas y devuelve 409 ante conflicto de reactivación." Solo ADMIN administra; ADMIN, WAITER y CASHIER listan (los no admin solo activas); WAITER identifica mesa.
- **S5** QR: formato `MONGUI:MESA:<n>:<token>`. Token = HMAC derivado (≥128 bits), no se guarda. "regenerar QR invalide el QR anterior y libere el bloqueo, pero mantenga el PIN actual." "Si el PIN debe cambiar, implementa una acción separada de regeneración de PIN y documenta su comportamiento." "Asegura que el token anterior nunca vuelva a ser válido tras desactivar y reactivar una mesa." "Al desactivar/reactivar una mesa, invalida el QR anterior."
- **S6** `TABLE_SECRET`: "debe ser obligatorio en los entornos que generan o verifican QR/PIN. No uses un secreto por defecto en producción." Mínimo 32 caracteres; el arranque falla si falta.
- **S7** PIN: 4 dígitos derivado por HMAC. "Mantén el límite de 5 intentos y bloqueo de 15 minutos." "Verifica que el contador y el bloqueo sean atómicos ante intentos concurrentes." "No devuelvas detalles que permitan enumerar PINs o usuarios."
- **S8** Pase de mesa: "Documenta formato, firma, expiración de 4 horas y validación." "Incluye pruebas de pase expirado, firma inválida y mesa desactivada." "No implementes aún consumidores de pedidos."
- **S9** Interfaz: identidad Monguí; responsive en 360, 390, 768 y 1280 px; sin desbordamiento horizontal; controles táctiles ≥44 px; navegación según permisos. "La hoja QR A4 debe probarse en impresión y en vista móvil."
- **S10** Dependencia: "Aprobado qrcode-generator@2.0.4." Confirmar licencia MIT, cero dependencias runtime e impacto real en el build. "No agregues otras dependencias sin aprobación."
- **S11** Restricciones: sin inventario, pedidos, cocina, cuentas, TAB, cobros ni pagos; sin código de La Cava; sin secretos en el repo; sin push; no avanzar a la Fase 3.

## Decisiones de diseño (derivadas, sujetas a S1–S11)

- D1 Rutas: `/api/v1/categories`, `/products`, `/tables`. Errores en ProblemDetail con propiedad `code`. `POST /tables/resolve` (WAITER) recibe `{qr}` o `{number, pin}`: el token no viaja en la URL.
- D2 PIN fallido: respuesta genérica sin contador de intentos; mesa desactivada → `TABLE_INACTIVE` sin comparar el PIN; bloqueada → `PIN_LOCKED`. Atomicidad con bloqueo de fila (`FOR UPDATE`) y el contador se confirma aunque el intento falle.
- D3 El contador de fallos no caduca por ventana; solo se reinicia con éxito, bloqueo o regeneración (limitación conocida).
- D4 Pase: `MP1.<mesaId>.<usuarioId>.<exp>.<firma>`; se verifica con el mismo `TABLE_SECRET`. Sin endpoint de verificación ni consumidores.

## Tasks

- [x] **T1** Backend menú (V3, V4, servicio, controlador, seguridad, pruebas) — S1–S3 — inline — commit del slice T1 (`feat(backend): menú…`); `./mvnw clean verify` 135 pruebas, 0 fallos (19 nuevas)
- [x] **T2** Backend mesas, QR, PIN y pase (V5, `TABLE_SECRET`, pruebas) — S4–S8 — inline — commit del slice T2 (`feat(backend): mesas…`); `./mvnw clean verify` 180 pruebas, 0 fallos (45 nuevas); falta verificador independiente (Risk 2 y 5)
- [ ] **T3** Frontend menú — S1–S3, S9 — inline —
- [ ] **T4** Frontend mesas, hoja QR y `qrcode-generator` — S4–S10 — inline —
- [ ] **T5** Pruebas responsive, docs/18 y cierre — S9, S11 — inline —

## Log

- **L1** (2026-12-03, usuario): "Apruebo el plan de la Fase 2 con los seis defaults, con estos ajustes adicionales antes de implementar: [...]" (ver S3–S10, citados arriba). "Puedes comenzar la Fase 2 con estos criterios. Mantén los slices pequeños, ejecuta pruebas unitarias, integración y responsive, y no avances a la Fase 3. No hagas push ni publiques el proyecto." Alcance original: "Fase 2 aprobada: MENÚ Y MESAS." con menú (categorías, productos, tipo DISH o DIRECT, sin temporadas) y mesas (administración, QR `MONGUI:MESA:`, PIN y pase, permisos por rol), interfaz responsive en 360/390/768/1280.
- **L2** Seis defaults aprobados: (1) formato `MONGUI:MESA:<n>:<token>`; (2) bloqueo del PIN en base de datos, se libera al regenerar el QR o a los 15 min; (3) pase emitido al resolver, con servicio que lo verifica y sin consumidores; (4) estado de mesa solo libre o desactivada; (5) cashier ve `GET /tables` sin datos de cuenta; (6) orden de categorías por `position`, movible arriba o abajo.
- **L4** T1: no se observó RED antes de implementar (escribí el código antes que las pruebas); se compensó escribiendo todas las reglas de S1–S3 como pruebas y corrigiendo lo que fallaron. Fallos reales hallados y corregidos: `LazyInitializationException` al leer la categoría fuera de la transacción (`open-in-view: false`; ahora `findDetailed` con join fetch) y el slice `UsersApiSecuritySliceTest` necesitó mocks de los servicios de menú. Un fallo del test `visibility` era una expectativa mía equivocada (el filtro `active` del admin mira el flag del producto, no el de su categoría), no del código. Riesgo T1: `Risk: none` (suma rutas y tablas nuevas; el único cambio en código compartido es `BusinessException.coded`, aditivo).
- **L5** T2: comportamiento documentado en `docs/18-fase-2-menu-y-mesas.md`. Regenerar QR conserva el PIN y libera el bloqueo; el PIN se regenera por una acción separada (`POST /tables/{id}/pin/regenerate`). Activar o desactivar sube la versión del QR (el token anterior nunca vuelve a valer, ni tras reactivar). Verificado con mutación: quitando el `FOR UPDATE` de `lockActiveByNumber`, `concurrentAttemptsAreAtomic` falla (restaurado); sin mutación, 24 intentos simultáneos dan exactamente 4 `PIN_INVALID` y 20 `PIN_LOCKED`. Un `backend/.env.example` sin versionar apareció en el árbol sin que yo lo creara; no se incluyó en ningún commit. `Risk: item 2 (secretos, QR/PIN/pase y permisos) e item 5 (variable de entorno obligatoria nueva `TABLE_SECRET`, también en `application-prod.yml`)`. Compatibilidad del cambio en `UsersApiSecuritySliceTest`: solo mocks nuevos.
- **L3** Ruta: todo inline (sin razón de escritor: las unidades dependen del contrato de la API y comparten archivos de navegación). Engram: proyecto `mongui-app` detectado; el espejo se refresca por transición de tarea.
