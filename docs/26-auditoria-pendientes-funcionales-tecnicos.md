# 26. Auditoría de pendientes funcionales y técnicos

Fecha: 2026-12-08. Rama `feat/fase-7-paridad-admin`. Continúa `docs/24` (auditoría integral y correcciones) y `docs/25` (guion manual). **No se hicieron commits, push ni cambios de código en esta ronda**; este documento es nuevo y queda sin confirmar.

## 1. Alcance, entorno y reglas

- Git al inicio: los cuatro commits locales están presentes: `4c8bafb` (H-02), `9c4471c` (H-01), `62bf451` (H-08/H-09) y `42c27b1` (auditoría). Sin staging. Sin confirmar desde antes: `InventoryIntegrationTest.java`, `docs/21` a `docs/23` (modificados), `docs/25`, `backend/.env.example`, `backend/seed/`.
- Servicios usados: frontend 4203, backend 8092, PostgreSQL 5433 con la base funcional `mongui_flow`; Maven solo contra `mongui_val_test` (puerto 5433). No se tocaron PostgreSQL 5432, frontend 4202 ni backend 8082. **El backend 8092 se reinició una sola vez, con autorización expresa y solo después de terminar la prueba de bloqueo en curso (sección 7.2); no se detuvo ningún otro servicio.** Con autorización expresa también se abrió la caja (sección 4.4) y después se cerró con arqueo (sección 9.1). No se modificaron secretos ni archivos `.env`.
- Sin mocks ni interceptación HTTP en las pruebas de navegador. No se borraron datos de prueba existentes.
- Los datos nuevos son identificables (prefijos `AUD-C…`, `AUD-UI-…`, `AUD-COSTO-…`, `aud_lock02`); ver sección 12.

### Niveles de evidencia

| Nivel | Qué significa | Dónde se usa |
|---|---|---|
| **API** | HTTP real contra el backend 8092, comparado con SQL en `mongui_flow` | Compras, logo, QR/PIN, costos, informes |
| **Integración** | Pruebas Maven con contexto Spring y PostgreSQL, solo `mongui_val_test` | `InventoryIntegrationTest` |
| **Navegador** | Chrome real (Playwright, sin mocks): 4203 → 8092 → PostgreSQL | Compras, logo, hoja de QR, dashboard |
| **Lectura de código / SQL de catálogo** | Revisión de fuentes y consultas de solo lectura | H-03, H-04, H-05, H-06, H-07, R-01 |
| **Física** | Requiere teléfono, impresora o intervención del propietario | Sección 10 |

Una pantalla que existe no cuenta como validada: cada "validado" de este documento indica qué se ejecutó y con qué resultado.

## 2. Resumen de resultados por módulo

| Módulo / tema | Estado | Evidencia principal |
|---|---|---|
| Compras: presentaciones, unidades, conversión, recepción | **Validado** (API + SQL + navegador) | 3 |
| Costo del ingrediente (módulo Costos) | **Validado** (API + SQL) con una observación de diseño | 3.7 |
| Configuración: logo | **Validado** (API + navegador + restauración comprobada + comprobante real con logo); solo la impresión en papel queda **física** | 4 |
| Dashboard | **Aprobado** en entorno aislado: vacío, parcial (con SQL) y error real con reintento, en 390/768/1280; sin probar importes altos ni actualización en vivo | 5 |
| Mesas: QR, hoja, PDF, PIN | **Validado** en lo no físico; cámara, HTTPS e impresión **pendientes** | 6 |
| `InventoryIntegrationTest` | **Corregida y en verde** (34/34 sobre `mongui_val_test`), sin commit | 8 |
| H-03 trazabilidad | **Brecha confirmada**: casi todo queda en BD, casi nada en logs | 7.1 |
| H-04 bloqueo de login | **Verificado**, incluido el reinicio del backend (el bloqueo se pierde) | 7.2 |
| H-05 índices | **Propuesta técnica** lista (solo lectura) | 7.3 |
| H-06 documentación | **Contradicciones identificadas** con correcciones recomendadas | 7.4 |
| H-07 advertencias | **Reproducidas y clasificadas**: ninguna es error | 7.5 |
| R-01 cobro con platos sin entregar | **Probado en navegador** con cuenta nueva; tres alternativas para decisión del propietario | 7.6 |
| Integridad global | **19 comprobaciones de solo lectura, 0 incidencias** | 9 |

## 3. Compras: presentaciones y unidades (`/compras`)

Registro: `evidence-compras-api.log` y `evidence-compras-ui.log`. Se crearon artículos propios (`AUD-C…`), no se tocó `AUD Ingrediente` (3000 g) ni las compras 1 y 2.

### 3.1 Modelo, tal como está implementado

- Unidades base: `GRAM`, `MILLILITER`, `UNIT`. Unidades de entrada: `G`, `KG`, `LB`, `ML`, `L`, `UNIT`. Una unidad solo es compatible con su tipo base.
- La **libra equivale a 500 g** (propiedad `mongui.inventory.pound-grams`, 500 por defecto). No es la libra internacional (453,59 g): es una decisión de negocio a confirmar (sección 11).
- Las cantidades de existencias son enteras en la unidad base. La cantidad comprada admite hasta 3 decimales y debe convertirse a un entero exacto.
- Una presentación (por ejemplo "Bulto 2 kg") pertenece a un artículo y guarda su cantidad base. El borrador guarda `base_quantity = null`; **se calcula al recibir**.
- Una compra no puede repetir un artículo en dos líneas.
- El artículo **no guarda costo**: el costo vive en la línea de compra y en el movimiento de entrada (ver 3.7).

### 3.2 Alta y consulta de presentaciones (API)

Creadas: `Bulto 2 kg` (2 KG → base 2000), `Caja x 12` (12 UNIT → base 12) y `Garrafa 5 L` (5 L → base 5000). La interfaz ofrece, por artículo, solo unidades compatibles y sus presentaciones; un artículo sin presentación ofrece únicamente `g`, `kg` y `lb` (cobertura de "productos sin presentación").

Presentaciones inválidas, todas rechazadas con 422: cantidad 0 y negativa ("La cantidad debe ser mayor que 0."), unidad ML sobre un artículo en gramos (`UNIT_INCOMPATIBLE`), fracción de unidad (`UNIT_INCOMPATIBLE`) y 5000 kg (`QUANTITY_OUT_OF_RANGE`, máximo 1.000.000 en la unidad base).

### 3.3 Escenarios de conversión (API + SQL; interfaz en U1)

| Caso | Entrada | Base esperada | Stock antes → después | Total | Resultado |
|---|---|---|---|---|---|
| E1 | 3 × `Bulto 2 kg`, costo 10.000 | 6.000 g | 0 → 6.000 | 30.000 | OK |
| E2 | 1,5 kg, costo 8.000 | 1.500 g | 6.000 → 7.500 | 12.000 | OK |
| E3 | 250 g, costo 20 | 250 g | 7.500 → 7.750 | 5.000 | OK |
| E4 | 2 lb, costo 5.000 | 1.000 g (libra = 500 g) | 7.750 → 8.750 | 10.000 | OK por diseño |
| E5 | 2 × `Caja x 12`, costo 24.000 (unidades) | 24 | 0 → 24 | 48.000 | OK |
| E6 | 5 unidades, costo 2.500 | 5 | 24 → 29 | 12.500 | OK |
| E7a | 2 L, costo 9.000 (mililitros) | 2.000 ml | 0 → 2.000 | 18.000 | OK |
| E7b | 1 × `Garrafa 5 L`, costo 40.000 | 5.000 ml | 2.000 → 7.000 | 40.000 | OK |
| U1 (navegador) | 2 × `Bulto 2 kg`, costo 9.000 | 4.000 g | 8.750 → 12.750 | 18.000 | OK; la pantalla mostró subtotal y total $ 18.000 antes de guardar |

En cada caso se comparó: la respuesta de la API (`quantity → base`, `subtotal`), `purchase_line.base_quantity` y `subtotal`, el movimiento `ENTRY` (`quantity_change`, `quantity_after`, `unit_cost`, `line_cost`) y el stock del artículo. Coincidieron las tres capas. El stock **no cambia mientras la compra es borrador**.

### 3.4 Recepción, doble recepción y concurrencia

| Prueba | Resultado |
|---|---|
| Doble recepción de una compra ya recibida | 409 `ALREADY_RECEIVED`; stock sin cambio; 1 solo movimiento |
| 4 recepciones simultáneas de una compra ya recibida | 409, 409, 409, 409 |
| 5 recepciones simultáneas de una compra nueva (1 × `Caja x 12`) | una respondió 200 y cuatro 409; stock +12 una sola vez; 1 movimiento |
| Cancelar un borrador | 200; sin movimiento ni cambio de stock |
| Recibir una compra cancelada | 409 `PURCHASE_CANCELLED` |
| Cancelar dos veces | 409 `ALREADY_CANCELLED` |
| Cancelar una compra recibida | 409 `PURCHASE_RECEIVED` ("corrige el inventario con un ajuste") |
| Editar una compra recibida | 409 `PURCHASE_NOT_DRAFT` |
| Comprar un artículo inactivo | 409 `ITEM_INACTIVE` |

### 3.5 Cantidades y costos inválidos

| Caso | Resultado |
|---|---|
| Cantidad 0 o negativa | 400, "La cantidad debe ser mayor que 0." |
| Costo 0 o negativo | 400, "El costo unitario debe ser mayor que 0." |
| Costo 100.000.001 | 400, "El costo unitario es demasiado grande." |
| Compra sin líneas | 400, "La compra necesita al menos una línea." |
| ML sobre un artículo en gramos | 422 `UNIT_INCOMPATIBLE` |
| 1,5 unidades | 422 `UNIT_INCOMPATIBLE` |
| 1,23456789 kg | 422 `QUANTITY_NOT_EXACT` (máximo 3 decimales) |
| 0,5 g | 422 `QUANTITY_NOT_EXACT` (no es un entero en la unidad base) |
| 99.999.999.999 kg | 422 `QUANTITY_OUT_OF_RANGE` |
| Mismo artículo en dos líneas | 422, "Cada artículo puede aparecer una sola vez en la compra." |
| Presentación de otro artículo o inexistente | 404, "La presentación no existe." |
| Artículo inexistente | 404, "El artículo no existe." |
| **Línea sin unidad ni presentación** | **201: se acepta** y la cantidad se interpreta en la unidad base, solo si es entera (observación O-31) |

Ningún caso inválido creó compras: el conteo antes y después fue idéntico.

**Navegador (U3):** con un artículo en unidades, las cantidades `0`, `abc`, `-3` y vacío se bloquean en pantalla ("Escribe una cantidad mayor que 0 (hasta 3 decimales).") **sin enviar petición**; `1,5` sí llega al servidor y muestra su mensaje ("Un artículo en unidades no admite fracciones…"). No se creó ninguna compra.

### 3.6 Flujo completo en la interfaz (navegador)

Compra #15 (`AUD-UI-1`): alta con proveedor, documento y notas; guardado como borrador (stock sin cambio); aparece en el listado filtrado como "Borrador" con $ 18.000; al pulsar "Recibir compra" aparece la confirmación ("Se recibe completa, de una vez. Después no se puede modificar ni cancelar…"); tras confirmar el estado pasa a "Recibida", desaparecen los botones de recibir, cancelar y guardar, y se envía una sola petición `POST /purchases/15/receive`. SQL: `RECEIVED`, total 18.000, base 4.000, movimiento `ENTRY 4000 → 12750`.

### 3.7 Costo del ingrediente

El costo del ingrediente **no se actualiza en el artículo**: el módulo Costos lo calcula con el **último costo recibido** por unidad base (`subtotal ÷ base_quantity`). Comprobado con un producto propio (`AUD-C Plato Costo`, receta 100 g de `AUD-C759041 Harina`):

| Momento | Costo por gramo | Costo del plato (esperado → obtenido) |
|---|---|---|
| Última compra: 2 × Bulto 2 kg a 9.000 | 4,5 | 450 → **450** |
| Tras recibir 1 kg a 8.000 | 8 | 800 → **800** |
| Tras recibir 1 lb a 2.500 (libra = 500 g) | 5 | 500 → **500** |

También coinciden los platos AUD existentes (5 $/g × 300 g = 1.500; × 100 g = 500; × 450 g = 2.250). Consecuencia de diseño: **una sola compra con un precio atípico cambia al instante el costo y el margen de todos los platos que usen ese ingrediente** (sección 11, decisión D-3).

## 4. Configuración: logo del restaurante (`/configuracion`)

Registro: `evidence-logo.log`; capturas `logo-ui-*.png`.

### 4.1 Restauración, probada antes de cualquier carga

- **Estado original:** `mongui_flow` **no tenía logo** (`restaurant_logo` con 0 filas; `GET /logo` → 404; la identidad informa `hasLogo = false`). No había un logo real que sustituir.
- **Procedimiento de restauración:** `DELETE /api/v1/restaurant-profile/logo` (en la interfaz: "Eliminar logo" → "Sí, eliminar").
- **Comprobación previa:** subir un logo de prueba (200) y eliminarlo (200) devolvió `restaurant_logo` a 0 filas y `GET /logo` a 404. Solo después se hicieron las demás pruebas. Estado final: 0 filas, `logo_updated_at = null`.
- Efecto residual benigno: `restaurant_profile.updated_at` quedó modificado (la fecha de la última actividad del logo); el nombre y demás datos del perfil no cambiaron.

### 4.2 Reglas del backend (código `LogoValidator`) y resultados

Se valida por **contenido**, nunca por nombre ni tipo declarado: PNG o JPEG por firma, tamaño máximo 1 MB, máximo 2000 × 2000 px, imagen decodificable.

| Archivo | Resultado |
|---|---|
| PNG 200×80 y JPEG 200×80 válidos | 200; el `GET` devuelve exactamente los mismos bytes (hash igual), con su tipo y `ETag` |
| PNG 2000×2000 (límite) | 200 (aceptado) |
| 0 bytes | 400 `LOGO_EMPTY` |
| Texto con extensión `.png` | 422 `LOGO_INVALID` |
| Solo la cabecera PNG (8 B) y PNG truncado (60 B) | 422 `LOGO_INVALID` |
| GIF y SVG | 422 `LOGO_INVALID` |
| PNG de 2001×10 | 422 `LOGO_DIMENSIONS` |
| PNG de 1,69 MB | 413, "El logo no puede superar 1 MB." |
| Sin token | 401 |

Reemplazo PNG → JPEG: cambia el tipo y el `ETag`; la BD guarda `image/jpeg` con el tamaño exacto. El `GET` responde con `X-Content-Type-Options: nosniff`.

### 4.3 Navegador

Con logo: vista previa cargada de verdad (200×80), el botón dice "Reemplazar logo" y la vista previa del comprobante muestra el logo (`receipt-logo`). Los rechazos (texto como `.png`, GIF, 1,69 MB, 2001 px) muestran su mensaje y **no cambian el logo guardado**. Reemplazo válido por la interfaz: correcto y persistido. Eliminar: pide confirmación ("¿Quitar el logo? Los comprobantes dejarán de mostrarlo."), "Conservar" no elimina, "Sí, eliminar" lo quita: aparece "Sin logo", el comprobante deja de mostrarlo y el botón vuelve a "Subir logo".

### 4.4 Comprobante real con logo (navegador, caja abierta con autorización)

Se abrió la caja (base 100.000), se cargó un logo de prueba y se cobró la cuenta nueva 38 (mesa 90, 1 plato de 13.000) con efectivo de 20.000. La pantalla mostró "Cambio a devolver $ 7.000" antes de confirmar y, al confirmar, el comprobante: "Cuenta cerrada · La mesa 90 quedó libre · Total cobrado $ 13.000 · Efectivo recibido $ 20.000 · Cambio $ 7.000", con el **logo cargado de verdad** (200 px) y el botón "Imprimir comprobante". SQL: cuenta `CLOSED`, pago 13.000 en `CASH`, mesa 90 libre y efectivo esperado de la caja 113.000. Después se **retiró el logo de prueba** (0 filas). Captura: `r01-comprobante-con-logo-1280.png`.

### 4.5 Qué no se validó

- La **impresión en papel** del comprobante (física, sección 10).
- La carga con un archivo de exactamente 1.048.576 bytes (el límite); sí se probó 1,69 MB (rechazado).
- Los permisos por rol del logo (solo ADMIN sube y elimina) se revisaron en el código, pero no se ejercitaron con los demás roles; sí el 401 sin token.

## 5. Dashboard (`/dashboard`)

Registro: `evidence-dashboard.log`; capturas `dashboard-ronda3-1280.png` y `-390.png`.

### 5.1 Validado (navegador + SQL)

| Indicador en pantalla | SQL | Resultado |
|---|---|---|
| Recaudado hoy $ 37.000 (1 cuenta cobrada) | 1 pago hoy (zona de Bogotá), 37.000 | OK |
| Ticket promedio $ 37.000 | 37.000 ÷ 1 | OK |
| Cuentas abiertas 3 (1 esperan cobro) | `OPEN` = 3, `PAYMENT_REQUESTED` = 1 | OK |
| Por cobrar $ 4.000 en 1 cuenta | suma de platos no cancelados de la cuenta en cobro = 4.000 | OK |
| Mesas ocupadas 4 de 7 | 7 mesas activas | OK |
| Caja cerrada | 0 turnos abiertos | OK |

Sin desborde horizontal en 390 y 1280 px. Cinco de las seis peticiones de datos respondieron 200; `GET /cash-sessions/current` respondió **404 cuando no hay caja abierta** (lo esperado, y la pantalla lo traduce como "Caja cerrada"; deja un error en la consola del navegador, observación O-34).

El informe de ventas de diciembre coincide con SQL (3 cuentas, 130.000; efectivo 95.000 y Nequi 35.000).

### 5.2 Entorno aislado y resultados de los tres escenarios (Chrome real, sin mocks)

**Entorno** (todo en localhost, sin tocar 5432, 5433-`mongui_flow`/`mongui_val_test`, 4202, 4203, 8082 ni 8092):

| Elemento | Valor |
|---|---|
| Base | `mongui_dash_test` (nueva, propietario `mongui_val`, creada con una única sentencia `CREATE DATABASE` como superusuario; el resto con `mongui_val`). **Se conserva con sus datos.** |
| Migraciones | Flyway V1–V17 aplicadas (17 de 17, `success`) |
| Backend | puerto 8093, perfil `prod`, JAR construido desde `HEAD` = `42c27b1` (incluye H-01, H-02 y H-08/H-09) en un directorio aparte; `gestion-0.0.1-SNAPSHOT.jar`, 59 950 431 bytes, SHA-256 `a10b0b4cfd2e3ea2…` |
| Frontend | `ng serve` en 4204 con proxy temporal al 8093 (archivo fuera del repo) |
| Uso exclusivo de la base | El pool del 8093 abrió 10 conexiones solo a `mongui_dash_test`; las 10 conexiones a `mongui_flow` pertenecen al 8092 |
| Datos de prueba | prefijo `AUD-D` / usuarios `aud_mesero`, `aud_cajero`, `aud_cocina` (más el administrador inicial) |

**Escenario A: vacío (APROBADO).** Base con solo el administrador. Tarjetas: "Caja cerrada", Recaudado hoy $ 0 (0 cuentas cobradas), Ticket promedio $ 0 ("Sin cobros hoy"), Cuentas abiertas 0, Por cobrar $ 0 ("Nada por cobrar"), Mesas ocupadas 0 de 0, Cocina "Sin pedidos en cocina", Inventario "Sin alertas de inventario". Sin alertas de error, sin desborde horizontal y 0 errores de JavaScript en 390, 768 y 1280 px. La única respuesta ≥ 400 es `404 /cash-sessions/current`, esperada cuando no hay caja abierta (ver O-34; aparece como línea roja en la consola del navegador). El dashboard no tiene gráficos, solo tarjetas. Recorrido de los 14 enlaces del menú con base vacía: todos abren su pantalla sin alertas de error.

**Escenario B: datos parciales (APROBADO).** Datos: 4 mesas, 1 plato ($ 12.000) y 1 bebida ($ 3.000); caja abierta con base $ 50.000; mesa 1 con un plato cancelado (los $ 12.000 no cuentan) y pago mixto efectivo $ 20.000 + Nequi $ 7.000; mesa 2 pagada en efectivo $ 18.000; mesa 3 abierta con un plato pendiente en cocina; mesa 4 con cobro solicitado y una bebida entregada ($ 3.000).

| Indicador | Pantalla | SQL de solo lectura |
|---|---|---|
| Recaudado hoy / cuentas cobradas | $ 45.000 / 2 | $ 45.000 / 2 |
| Ticket promedio | $ 22.500 | $ 22.500 |
| Cuentas abiertas / esperan cobro | 1 / 1 | 1 / 1 |
| Por cobrar | $ 3.000 en 1 cuenta | $ 3.000 |
| Mesas ocupadas | 2 de 4 | 2 de 4 |
| Efectivo esperado (caja) | $ 88.000 | $ 88.000 (50.000 + 20.000 + 18.000) |
| Cocina pendientes / en preparación / listos | 1 / 0 / 0 | 1 / 0 / 0 |

Los pagos no se duplican (suma de líneas de pago = suma de pagos = $ 45.000) y el plato cancelado ($ 12.000) no entra en ningún total. Los mismos valores salen en 390, 768 y 1280 px, sin desborde, sin respuestas ≥ 400, sin errores de consola ni de JavaScript. Persistencia: tras un nuevo inicio de sesión el recaudado sigue en $ 45.000. Las secciones vacías (Inventario) no contaminan a las que tienen datos.

**Escenario C: error de carga real (APROBADO).** Mecanismo: renombrar **solo en `mongui_dash_test`** la tabla `inventory_item` a `inventory_item_aud_tmp` (0 filas, sin tablas de migraciones; el rename solo cambia metadatos y conserva las 5 claves foráneas). Eso hace fallar únicamente `GET /inventory/alerts` (HTTP 500 real), que alimenta la tarjeta "Inventario". Resultado en 390, 768 y 1280 px: la tarjeta muestra "No se pudo cargar." con botón "Reintentar"; las demás tarjetas (caja, ventas, cuentas, mesas, cocina) siguen con sus valores; sin desborde ni errores de JavaScript (solo el 500 en la consola). Reintentar con el fallo activo vuelve a mostrar el error sin romper la página; se puede navegar a otros módulos. **Restauración inmediata** con la operación inversa (`inventory_item` existe, la temporal no, 0 filas, 5 FKs) y, tras pulsar "Reintentar", la tarjeta se recupera ("Sin alertas de inventario") y `GET /inventory/alerts` responde 200.

**Pruebas aprobadas:** A (vacío, 3 anchos + recorrido de menú), B (parcial, 3 anchos + comparación SQL + persistencia), C (error, reintento fallido y exitoso, 3 anchos, restauración verificada). **Fallidas:** ninguna. **Bloqueadas / no probadas en esta ronda:** valores elevados (no se crearon importes grandes) y la actualización automática tras nuevos pedidos y pagos con el Dashboard abierto.

**Cierre del entorno:** se detuvieron solo los procesos propios del 8093 y del 4204; `mongui_dash_test` y sus datos quedaron (4 cuentas, 2 pagos, 1 turno de caja abierto con base $ 50.000). Servicios 5432, 5433, 4202, 4203, 8082 y 8092 siguieron arriba durante toda la prueba. Sin commits. Evidencia: `evidence-dashboard-aislado.log` y capturas `dash-aislado-{A,B,C}-{390,768,1280}.png` y `dash-aislado-C-recuperado-1280.png`.

## 6. Mesas: QR, hoja y PIN (`/mesas`)

Registro: `evidence-mesas-qr.log`; `hoja-qr-ronda3.pdf` y `hoja-qr-ronda3-1280.png`. Los PIN y los tokens completos **no** se escribieron en los registros (solo prefijo y huella corta).

| Prueba | Resultado |
|---|---|
| QR vigente de las mesas 1, 2, 3 y 91 | 200; formato `MONGUI:MESA:<n>:…` con el número correcto; PIN de 4 dígitos |
| QR de cada mesa == QR de la hoja de QR | Idénticos en las 4 mesas comparadas |
| Hoja de QR | 7 mesas activas; dos consultas idénticas; en el navegador, 7 tarjetas con 7 gráficos QR |
| PDF de la hoja (navegador, `print`) | Generado (42 KB) |
| `qr_version` y `pin_version` tras consultar 4 QR, la hoja dos veces, abrir la hoja y generar el PDF | **Sin cambios** (comparación completa de las 7 mesas) |
| QR vigente de las mesas 1, 2 y 3 resueltos por un mesero | 200 con la mesa correcta |
| Token alterado, número ajeno con token ajeno, sin token, formato ajeno, mesa inexistente | 404 `QR_INVALID` en los cinco |
| Un administrador intenta resolver | 403 (solo el mesero) |
| QR antiguo tras rotarlo (mesa de prueba 91) | 404 `QR_INVALID`; el nuevo resuelve (200) |
| Rotación del QR de la mesa 91 | `qr_version` 5 → 6; PIN y `pin_version` sin cambio |
| Acceso por número y PIN (mesas 2 y 3) | 200 |
| PIN incorrecto (un intento) | 422 `PIN_INVALID`; luego el correcto entra (200) |
| PIN con formato inválido / número sin PIN | 400 / 400 |
| **Mesa 1** | **Sin cambios: `qr_version = 3`, `pin_version = 1`** |

El único cambio de datos de esta prueba fue la rotación del QR de la mesa de prueba 91 (la mesa 1 no se tocó). El bloqueo del PIN tras 5 fallos no se reprobó (se cubrió en rondas anteriores).

No validado (físico): escaneo con la cámara de un teléfono, HTTPS en el celular e impresión en papel (sección 10).

## 7. Hallazgos técnicos H-03 a H-07 y R-01

### 7.1 H-03: trazabilidad de negocio (solo lectura)

Se revisaron las 9 sentencias de log del backend (`LoginAttemptService`, `GlobalExceptionHandler`, `StreamHub`, `IdempotencyPurgeJob`, `AttemptLimiter`, `FirstAdminInitializer`) y el log real del 8092 durante toda esta ronda (decenas de inicios de sesión, compras, recepciones, cargas de logo, rotación de QR): **solo apareció una línea de aviso por cada bloqueo de usuario** y las líneas de arranque. Ninguna sentencia imprime contraseñas, JWT ni PIN. El patrón de log de producción (`%5p [%t] %logger{36} : %m%n%wEx`) **no incluye fecha ni hora**: depende de que journald la agregue.

| Evento | ¿Log? | ¿Rastro en BD? (quién y cuándo) | Evaluación |
|---|---|---|---|
| Inicio de sesión correcto | No | No (no hay último acceso) | **Ausente** |
| Intento fallido (1 a 4) | No | No (contador en memoria) | **Ausente** |
| Bloqueo por intentos | Sí, aviso: usuario, minutos e intentos; sin hora propia | No | Parcial |
| Intentos durante el bloqueo | No | No | **Ausente** |
| PIN de mesa: fallos y bloqueo | No | Estado persistido (`pinLocked`, `pinLockedUntil`), sin actor | Parcial |
| Apertura de caja | No | Sí: `opened_by`, `opened_at` | Solo BD |
| Cierre de caja y arqueo | No | Sí: `closed_by`, `closed_at`, diferencia | Solo BD |
| Ingresos y egresos de caja | No | Sí: `cash_movement.user_id`, `created_at` | Solo BD |
| Pagos | No | Sí: `payment.cashier_id`, `paid_at`; el rechazo de un pago no deja rastro | Solo BD (sin rechazos) |
| Cancelación de platos | No | Sí: `cancelled_by`, `cancelled_at` y el movimiento de reposición; el rechazo `REQUIRES_APPROVAL` no deja rastro | Solo BD (sin rechazos) |
| Compras: crear, recibir, cancelar | No | Sí: `created_by`, `received_by/at`, `cancelled_by/at` | Solo BD |
| Movimientos de inventario | No | Sí: `inventory_movement.user_id`, `created_at` | Solo BD |
| Configuración del restaurante y logo | No | Sí, **solo el último cambio**: `updated_by`, `updated_at`, `logo_updated_at` | Parcial |
| Proveedores | No | Sí, solo el último cambio: `updated_by` | Parcial |
| Usuarios: crear, cambiar rol, activar, restablecer clave | No | **No** (solo `created_at`) | **Ausente** |
| Menú: productos, categorías, precios | No | **No** (solo `created_at`; sin historial de precios) | **Ausente** |
| Mesas: activar/desactivar, rotar QR, regenerar PIN | No | **No** (solo la versión) | **Ausente** |
| Recetas y vínculos producto–inventario | No | **No** | **Ausente** |
| Error no controlado | Sí, con traza; sin usuario ni petición | No | Parcial |
| Violación de integridad | Sí, aviso con el mensaje de la causa (puede incluir valores de la fila) | No | Parcial |

**Conclusión:** los eventos **de dinero e inventario sí identifican usuario y fecha en la BD**, pero no hay trazabilidad en logs y, sobre todo, **faltan por completo los cambios administrativos** (usuarios, precios, mesas, QR/PIN, recetas) y los accesos (éxito y fallo). No se agregó ningún log.

### 7.2 H-04: bloqueo de inicio de sesión

Parámetros en `application.yml`: `app.auth.max-failed-attempts: 5` y `app.auth.lockout: PT15M`. Implementación: `LoginAttemptService` sobre `AttemptLimiter`, **en memoria de una sola instancia**, con el reloj inyectado.

Prueba real contra el 8092 con un usuario de prueba (`aud_lock02`, perfil de cocina; la corrida anterior fue inválida porque el alta falló y se descartó, ver el registro). Registro: `evidence-h04-bloqueo-login.log`.

| Prueba | Resultado |
|---|---|
| 4 fallos y luego la clave correcta | 200: **el éxito reinicia el contador** |
| 5 fallos seguidos | El 5.º fija el bloqueo de 15 minutos (aviso en el log) |
| Intento erróneo durante el bloqueo | 401 con el mismo mensaje que una clave mala |
| **Clave correcta durante el bloqueo** | **401**: no entra |
| Usuario inexistente, 6 intentos | Mismo 401; también se "bloquea" y se registra su nombre |
| Intento erróneo a mitad del bloqueo (~7 min) | 401; **no extiende** el bloqueo |
| Clave correcta a los 920 s (15 min 20 s) | **200: el bloqueo venció a los 15 minutos** y el usuario vuelve a entrar |

Observaciones: el usuario bloqueado **no recibe un mensaje distinto** (no se puede distinguir de una clave incorrecta; bueno contra la enumeración, pero el usuario legítimo no sabe por qué falla); no hay encabezado `Retry-After`; **un atacante que conozca un nombre de usuario puede bloquearlo 15 minutos de forma repetida** (incluido el administrador), porque no hay dimensión por IP ni desbloqueo manual; y **un reinicio del backend borra todos los bloqueos** (en memoria, según el código y su documentación), igual que ocurriría con más de una instancia. Contrasta con el PIN de mesa, cuyo bloqueo sí es persistente.

**Reinicio del backend (ejecutado con autorización, después de terminar la prueba anterior; `evidence-h04-reinicio.log`):** se bloqueó `aud_lock03` con 5 fallos y la clave correcta devolvió 401; se detuvo **solo** el proceso del 8092 y se levantó con el mismo JAR y las mismas variables; la clave correcta devolvió **200**. **Confirmado: el reinicio borra todos los bloqueos de login.** El 8092 sigue ejecutando el mismo JAR anterior (con el mensaje previo de H-08).

### 7.3 H-05: índices de claves foráneas (solo lectura de catálogo)

La base tiene **42 claves foráneas y 77 índices**. **19 claves foráneas no tienen ningún índice cuyo prefijo coincida con sus columnas** (criterio aplicado sobre `pg_constraint` y `pg_index`); las tablas son pequeñas hoy (la mayor tiene decenas de filas), por lo que **un `EXPLAIN` actual no es representativo**: el planificador elegirá un recorrido secuencial en cualquier caso.

| Clave foránea sin índice | Relevancia | ¿Crear? |
|---|---|---|
| `payment.cashier_id` | **Alta**: toda la actividad del cajero filtra `cashier_id = ? and paid_at >= ? and paid_at < ?` (4 consultas en `JdbcCashierActivityQueries`) | **Sí, compuesto `(cashier_id, paid_at DESC)`**, no solo la columna |
| *(no es clave foránea)* `payment.paid_at` | **Alta**: dashboard "hoy", informes y actividad filtran por rango de `paid_at`; **no hay ningún índice** que lo cubra | **Sí, `(paid_at)`** |
| `command_item.product_id` | Baja: solo agrupa en "más vendidos", sin filtrar | No por ahora |
| `command.sent_by`, `command_item.cancelled_by`, `inventory_movement.user_id`, `cash_movement.user_id`, `cash_session.opened_by/closed_by`, `purchase.created_by/received_by/cancelled_by`, `restaurant_profile.updated_by`, `supplier.updated_by` | Muy baja: referencian usuarios, que **no se eliminan** (se desactivan); el índice solo acelera el borrado o la actualización del padre | No |
| `inventory_movement.supplier_id`, `notification.command_id`, `notification.command_item_id`, `purchase_line.presentation_id`, `payment_line.method_code`, `recipe_line (product_id, product_mode)` | Muy baja: los padres no se borran y las tablas son pequeñas o se consultan por otra clave | No |

Riesgos de rendimiento: con el volumen de un restaurante (cientos de pagos al día) la ausencia de `payment.paid_at` no se nota durante meses; el riesgo crece con años de historial y los informes por mes. **Propuesta para revisión** (sin crear ni migrar): una migración futura con `create index ix_payment_paid_at on payment (paid_at)` y `create index ix_payment_cashier_paid on payment (cashier_id, paid_at desc)`, validada antes con un volumen sintético (por ejemplo 200.000 pagos) en una base desechable.

### 7.4 H-06: documentación (`docs/21`, `docs/22`, `docs/23`)

Estas tres copias de trabajo ya tienen modificaciones sin confirmar (actualizan "V1 a V17"). Aún contradicen la realidad en lo siguiente; **no se modificaron**:

| Documento y línea | Dice | Realidad | Corrección recomendada |
|---|---|---|---|
| `docs/21` l. 3 | Las migraciones V1–V17 y el SQL "**nunca se han ejecutado contra un PostgreSQL**" | V1–V17 se aplicaron en PostgreSQL 17.12 (`mongui_val_test`, `mongui_flow`); la suite completa pasó 688/688 | Reescribir como "validadas el 2026-12-08" y enlazar `docs/24` y `docs/26` |
| `docs/21` l. 63 | "No existe ninguna prueba de integración para caja, pagos, restaurante, compras/proveedores, costos, informes ni actividad del cajero" | **Sigue siendo cierto** como pruebas automáticas de integración; ahora hay evidencia API/navegador manual (docs/24 y 26) | Conservar, añadiendo que esa cobertura se verificó a mano y que falta automatizarla |
| `docs/21` sección 5 y tabla final | Comprobaciones pendientes como si nada se hubiera ejecutado | Parte ya ejecutada | Marcar lo realizado con fecha y evidencia |
| `docs/23` l. 15, 27, 34, 36, 49–50, 56–58, 76–79, 105 | La l. 15 describe bien la omisión por defecto (sin `DB_TEST_URL`); el problema son las clasificaciones: "IT omitida" y varias funciones "solo con mocks" | Las pruebas de integración **se ejecutan** con `DB_TEST_URL` sobre `mongui_val_test` y pasaron (688/688) | Reclasificar a "validado con BD real" donde aplique, citando la base y el resultado |
| `docs/23` l. 84–86 y brecha B5 (l. 148) | Cancelación de platos: "solo con mocks", "sin e2e de cancelación", IT omitida | Existe la interfaz (H-01), `ItemCancelStockIntegrationTest` 5/5 y `ItemCancelIntegrationTest`, y 29 de 30 comprobaciones de navegador en `docs/24` §14.4 (con una repetición); **no hay e2e automatizado en el repositorio** | Reclasificar; mantener B5 solo para la ausencia de e2e automatizado |
| `docs/23` y `docs/21` | No describen la política **D1** (el mesero repone al cancelar un plato pendiente) ni **D2** (el administrador no repone un plato en preparación o listo) más allá del guion manual (l. 205–207, que sí es coherente) | Políticas vigentes y probadas (V17, H-02) | Añadir una sección con D1/D2 y la migración V17 |
| `docs/23` | Sin H-08 ni H-09 | Una mesa con cuenta abierta o en cobro no se desactiva (409 `TABLE_HAS_OPEN_ACCOUNT`); desactivar/reactivar rota el QR y la interfaz advierte | Añadir ambos al módulo de mesas y a los guiones |
| `docs/21`, `docs/22`, `docs/23` | Sin cifras de la cobertura actual | Backend 688, frontend 609 (Vitest), Chrome sin mocks 13/13 en H-08/H-09 | Registrar las cifras y la fecha |
| `docs/22` l. 84 | "V1 a V17 hoy" | Correcto | Sin cambio |

### 7.5 H-07: advertencias (todas reproducidas; **ninguna es un error**)

| Advertencia | Reproducción | Tipo | Detalle |
|---|---|---|---|
| Presupuesto de `shell.scss` | `ng build --configuration production` termina bien ("Application bundle generation complete") con "shell.scss exceeded maximum budget. Budget 4.00 kB was not met by **2.43 kB** with a total of **6.43 kB**" | Advertencia real, no bloquea | El presupuesto es de la hoja de estilos de un componente; no se cambió ni se suprimió |
| `HV000271` (Hibernate **Validator**, no Hibernate ORM) | Aparece en los informes de las pruebas: "Using `@Valid` on a container (java.util.List) is deprecated. You should apply the annotation on the type argument(s)" | Advertencia real de obsolescencia | Tres declaraciones: `CommandRequests.Send.items`, `CashRequests.Count.counts` y `PaymentRequests.Pay` (líneas). `PurchaseRequests` ya usa la forma correcta `List<@Valid Line>`, que sirve de modelo. La validación funciona hoy |
| `HHH000247 ErrorCode 0, SQLState 23505` | En las pruebas de integración de concurrencia (3 avisos) | Ruido esperado | Violación de la clave única que las pruebas provocan a propósito (idempotencia) |
| Agente Java cargado dinámicamente (ByteBuddy/Mockito) | Salida de las pruebas | Advertencia del JDK, solo en pruebas | Será obligatorio habilitarlo explícitamente en un JDK futuro |
| Compilación Maven | La corrida de `InventoryIntegrationTest` no emitió ningún `[WARNING]` del compilador | — | No se hizo un análisis `-Xlint` completo |

### 7.6 R-01: solicitud de cobro con platos sin entregar

**Comportamiento actual**, probado en navegador con la cuenta 38 (mesa 90, plato `PENDING`) y confirmado por la evidencia API del 7-dic (`flujo-completo-corrida-final.log`, F5 y X7–X9):

1. El **mesero** solicita el cierre y la pantalla de confirmación dice solo "¿Solicitar el cierre de la cuenta? Ya no podrás agregar platos hasta reabrirla.": **no advierte del plato sin entregar**. Resultado: la cuenta pasa a "Cierre solicitado" (`PAYMENT_REQUESTED`).
2. El **cajero** ve la cuenta en "por cobrar" y, al abrirla, el aviso "Hay platos que aún no se han entregado. El cobro será rechazado hasta que se entreguen todos."
3. Para cobrar debe agregar un medio de pago (el botón de confirmar está deshabilitado hasta entonces). Al confirmar, el backend rechaza con **409 `UNDELIVERED_ITEMS`** y la pantalla muestra "No se puede cobrar: hay platos que aún no se han entregado. La cuenta sigue abierta; espera la entrega e inténtalo de nuevo." Tras el rechazo: cuenta `PAYMENT_REQUESTED`, 0 pagos, plato `PENDING`, sin comprobante.
4. Cuando cocina y mesero entregan el plato, el aviso desaparece y el cobro se completa (sección 4.4).
5. Orden de validación en el cobro: estado, **caja abierta**, versión de la cuenta, platos sin entregar, líneas y suma.

Observación O-37: el mensaje dice "La cuenta sigue abierta", pero la cuenta está en "Cierre solicitado". No se cambió ninguna regla.

El rechazo ocurre tarde (en caja) y el mesero no se entera. No se cambió ninguna regla.

| Alternativa | Qué cambia | Consecuencias operativas |
|---|---|---|
| **A. Mantener** (el cobro se rechaza en caja) | Nada | El cliente ya pidió la cuenta y espera en caja; el cajero debe llamar al mesero; la mesa queda "en cobro" con platos por entregar. Sin riesgo de cobrar de más |
| **B. Bloquear la solicitud del mesero** (recomendada) | Rechazar `request-close` con un mensaje que liste los platos pendientes; mantener el rechazo en caja como segunda defensa | Se detecta en el momento correcto y por quien puede resolverlo; un paso más en servicio. Cambia un contrato de la API (hoy devuelve 200) |
| **C. Permitir el cobro con una confirmación del cajero o administrador** | Cobrar con platos sin entregar tras confirmar y registrar el motivo | Más rápido en horas pico y cubre platos que el cliente rechazó; riesgo de cobrar algo no entregado y necesidad de un registro (ver H-03) |

## 8. `InventoryIntegrationTest.java`

- Diff (+6 −1): el método `onlyManualTypes` (S9) separa los casos. `SALE` y `SALE_REVERSAL` son tipos válidos del enumerado que el servicio rechaza para movimientos manuales: **422**. `entry` y la cadena vacía no son ningún tipo: **400**. La expectativa anterior exigía 400 para los cuatro.
- Se ejecutó la clase completa con `mvnit.sh -Dtest=InventoryIntegrationTest test`, que solo apunta a `jdbc:postgresql://127.0.0.1:5433/mongui_val_test` (la guarda exige un nombre terminado en `_test`). **No** se usó `mongui_flow`, ni `clean`, ni `flyway clean` ni `TRUNCATE` sobre ninguna otra base.
- Resultado: **34 pruebas, 0 fallos, 0 errores, 0 omitidas.** La prueba quedó completamente corregida y coherente con el nombre que declara. Sigue **sin confirmar** (cambio de la copia de trabajo): hace falta tu autorización para el commit.

## 9. Integridad global (solo lectura, `evidence-integridad-global.log`)

| Comprobación | Resultado |
|---|---|
| Libro de movimientos = existencias (por artículo) y `quantity_after` del último movimiento = existencia | 0 descuadres |
| Existencias negativas | 0 |
| Compras recibidas: suma base de líneas = suma de entradas; compras no recibidas sin movimientos | 0 / 0 |
| Subtotal de cada línea = cantidad × costo; total de cada compra = suma de subtotales | 0 / 0 |
| Cuentas cerradas con un único pago; cuentas abiertas o en cobro sin pago; una sola cuenta no cerrada por mesa | 0 incidencias |
| Pago = suma de sus líneas = suma de los platos no cancelados de la cuenta | 0 incidencias |
| Pagos sin turno de caja; turnos de caja abiertos | 0 / 0 |
| Platos cancelados sin responsable | 0 |
| Perfil del restaurante (1 fila) y logo (0) | Correcto |
| Históricos: compras 1 (recibida) y 2 (cancelada); cuentas 35 y 36 abiertas; `AUD Ingrediente` 3000 g | Intactos |
| Informe de ventas de diciembre vs SQL | 3 cuentas, 130.000, por medio idénticos |

No se reutilizó ni modificó ninguna de las cuentas abiertas.

### 9.1 Cierre controlado del turno 35 (navegador + API + SQL; `evidence-cierre-caja-turno35.log`)

Autorizado expresamente, con las condiciones: solo el turno 35, esperado exactamente 113.000, sin tocar pagos ni movimientos.

| Paso | Resultado |
|---|---|
| Precondiciones (API y BD) | Turno 35 `OPEN`, base 100.000, ventas en efectivo 13.000, entradas 0, salidas 0, **esperado 113.000** |
| Pantalla "Arqueo de caja" | Base $ 100.000, ventas $ 13.000, esperado $ 113.000 |
| Conteo registrado | 1 × 100.000 + 1 × 10.000 + 1 × 2.000 + 1 × 1.000 = **$ 113.000**; pantalla: contado 113.000, diferencia **$ 0**, resultado "Exacto" |
| "Guardar conteo" | 11 filas de conteo en BD (suma 113.000); el turno sigue abierto |
| "Cerrar caja" | Diálogo: esperado $ 113.000, contado $ 113.000, diferencia $ 0 (Exacto) y aviso de que no habrá más cobros en efectivo hasta abrir de nuevo; se confirmó el cierre |
| Turno 35 después | `CLOSED`; contado 113.000; diferencia 0; resultado `EXACT`; cerrado por el administrador de pruebas a las 12:34:59 UTC (07:34 hora local) |
| Otros turnos | 1 y 34 siguen `CLOSED` con sus fechas de cierre originales; turnos abiertos: 0; `GET /cash-sessions/current` responde 404 |
| Historial de caja | "3 turnos cerrados"; el primero es "Turno del 8/12, 07:27 · Exacto": base $ 100.000, ventas $ 13.000, entradas $ 0, salidas $ 0, esperado $ 113.000, contado $ 113.000, diferencia $ 0, observaciones "AUD prueba controlada de cierre turno 35" |
| Pago de 13.000 | Sigue registrado: pago 35, cuenta 38, turno 35, `CASH` 13.000, cajero de prueba |
| Comprobante | Reabierto desde la actividad del cajero: "Comprobante de pago · Cuenta 38 · Mesa 90 · 08/12/2026 07:30 · Efectivo · Valor $ 13.000 · Efectivo recibido $ 20.000 · Cambio $ 7.000 · Total $ 13.000" |

Capturas: `arqueo-turno35-*.png`, `historial-caja-turno35-1280.png`, `comprobante-pago-13000-reabierto-1280.png`. No se modificó ningún pago ni movimiento. La caja queda **cerrada**, igual que antes de esta ronda.

## 10. Pendientes de aceptación manual (físicos)

1. **Cámara y HTTPS en un teléfono real:** abrir la aplicación por HTTPS desde el celular del mesero, conceder el permiso de cámara y escanear el QR de una mesa; debe abrir esa mesa. Sin HTTPS el navegador no concede la cámara.
2. **Impresión de la hoja de QR:** imprimir `/mesas/hoja-qr` (o el PDF) en papel real, comprobar que cada QR es legible y que el número coincide con la mesa. **Imprimir el QR vigente de la mesa 1 (`qr_version = 3`) y reemplazar el anterior**; escanear el impreso.
3. **PIN en el teléfono:** entrar a una mesa con número y PIN y comprobar el bloqueo tras 5 fallos.
4. **Comprobante con logo en papel:** subir el logo real, cobrar una cuenta de prueba, imprimir el comprobante en la impresora definitiva y revisar logo, texto y ancho del papel (la pantalla ya está validada, 4.4).
5. **Piloto de un día con caja real** (`docs/24` sección 12).

## 11. Decisiones de negocio pendientes

| N.º | Decisión | Recomendación |
|---|---|---|
| D-1 | R-01: qué hacer con la solicitud de cobro con platos sin entregar | Alternativa B |
| D-2 | La libra equivale a 500 g (propiedad configurable) | Confirmar que es la libra comercial de tus proveedores |
| D-3 | El costo del ingrediente es el **último costo recibido**, no un promedio | Decidir si se prefiere un promedio ponderado para que una compra atípica no altere todos los márgenes |
| D-4 | Política del bloqueo de login: 5 intentos y 15 minutos, sin desbloqueo manual | Decidir si el administrador necesita desbloquear y si debe haber un límite por IP |
| D-5 | Alcance de la trazabilidad (H-03): qué eventos deben quedar en un registro de auditoría | Como mínimo accesos, caja, pagos, cancelaciones y cambios de usuarios, precios y mesas |
| D-6 | Una línea de compra sin unidad ni presentación | Rechazarla desde la API (hoy la interfaz nunca la envía) |

## 12. Datos de prueba creados en esta ronda

Se conservan (no se borró nada): artículos 35–37 (`AUD-C747926 Harina/Botella/Aceite`) y 38–41 (`AUD-C759041 Harina/Botella/Aceite/Inactivo`, este último inactivo); 6 presentaciones (`Bulto 2 kg`, `Caja x 12`, `Garrafa 5 L`, dos veces); compras 3 a 17 (recibidas salvo la 11 cancelada y la **12 en borrador**, `AUD-N7`); producto `AUD-C Plato Costo` (id 39) con su receta; usuario `aud_lock02`; QR de la mesa de prueba 91 en versión 6; usuario `aud_lock03`; **turno de caja 35, ya CERRADO** (sección 9.1), la cuenta 38 de la mesa 90 (cobrada y cerrada, pago de 13.000 por el cajero de prueba) y su plato entregado. Se creó además un intento de usuario `aud_lock01` que **no existe** (el alta falló), pero quedó bloqueado en memoria 15 minutos. Los `AUD-` previos, las cuentas 35 y 36 y la mesa 1 (qr3/pin1) están intactos.

## 13. Casos aprobados, fallidos y bloqueados

| Resultado | Casos |
|---|---|
| **Aprobados** | Conversiones E1–E7b y U1; recepción única, doble y concurrente; cancelaciones y estados de compra; 16 casos inválidos de compra y 5 de presentación; 5 entradas inválidas en la interfaz; costos tras tres compras; logo (carga, límites, rechazos, reemplazo, eliminación y restauración); dashboard (6 indicadores y responsive); QR/PIN (comprobaciones Q00–Q20); `InventoryIntegrationTest` 34/34; 19 comprobaciones de integridad |
| **Fallidos (producto)** | **Ninguno.** Errores de mi propio guion, corregidos y repetidos: alta de artículos sin `itemType` (400), una consulta SQL con columna inexistente, número de documento demasiado largo en 3 casos negativos, un artículo repetido en E7, el alta del usuario de bloqueo con un campo mal nombrado (la corrida se descartó y se repitió) |
| **Bloqueados** | Dashboard con importes altos y actualización en vivo (5.2); impresión física del comprobante y de la hoja de QR; cámara y HTTPS; prueba del límite exacto de 1 MB |
| **Parciales** | Roles distintos de administrador para el logo |

## 14. Observaciones técnicas

| N.º | Gravedad | Observación |
|---|---|---|
| O-31 | Baja | La API acepta una línea de compra sin unidad ni presentación y la interpreta en la unidad base (solo enteros). La interfaz no puede enviarla, pero "5" se leería como 5 g |
| O-32 | Informativa | Los errores de validación usan 400 (validación de formato) o 422 (regla de negocio) según el caso: cantidad 0 devuelve 400 y 0,5 g devuelve 422. La interfaz maneja ambos |
| O-33 | Baja | El administrador puede ser bloqueado 15 minutos por cualquiera que conozca su usuario (H-04) |
| O-34 | Informativa | `GET /cash-sessions/current` responde 404 cuando no hay caja abierta; deja un error en la consola del navegador del dashboard aunque la pantalla es correcta |
| O-35 | Media (diseño) | El costo y el margen de todos los platos dependen de la última compra recibida (D-3) |
| O-36 | Informativa | Subir o eliminar el logo actualiza `restaurant_profile.updated_at` |
| O-37 | Baja | El rechazo por platos sin entregar dice "La cuenta sigue abierta" cuando está en "Cierre solicitado"; la confirmación del mesero no advierte de platos pendientes (R-01) |

**No se encontraron defectos nuevos de gravedad media o alta** en esta ronda. Las brechas relevantes son las ya conocidas (H-03, H-04, H-05) con evidencia nueva.

## 15. Recomendaciones priorizadas

**Antes del piloto:**
1. H-03: registrar al menos inicios de sesión (éxito y fallo), caja, pagos, cancelaciones y cambios de usuarios, precios y mesas, con usuario, fecha, operación y resultado, sin contraseñas, JWT ni PIN.
2. Decidir R-01 (recomendada la alternativa B).
3. Reconstruir el JAR y reiniciar el 8092 para que cargue el mensaje definitivo de H-08 (pendiente de `docs/24`).
4. Completar la aceptación física (sección 10) y la preparación operativa (HTTPS, nginx, impresora, respaldo y restauración).

**Antes de producción:**
5. H-04: decidir la política y, si habrá más de una instancia o reinicios frecuentes, persistir el bloqueo y permitir el desbloqueo manual.
6. H-05: índices `payment (paid_at)` y `payment (cashier_id, paid_at desc)`, validados con volumen sintético.
7. H-06: actualizar `docs/21` a `23` con lo de la sección 7.4 y confirmar `InventoryIntegrationTest` (con tu autorización).
8. Automatizar pruebas de integración para caja, pagos, compras/proveedores, costos, informes y actividad del cajero.
9. Dashboard: probar importes altos y actualización en vivo reutilizando `mongui_dash_test` (conservada).

**Cuando convenga:**
10. H-07: migrar las tres anotaciones `@Valid` sobre `List` y revisar el presupuesto de `shell.scss`.

## 16. Evidencias

Carpeta `Documents/mongui-qa-evidencia-2026-12-08/`: `evidence-compras-api.log`, `evidence-compras-ui.log`, `evidence-logo.log`, `evidence-dashboard.log`, `evidence-mesas-qr.log`, `evidence-h04-bloqueo-login.log`, `evidence-integridad-global.log`; capturas `compras-ui-*.png`, `logo-ui-*.png`, `dashboard-ronda3-*.png`, `hoja-qr-ronda3-1280.png`; `hoja-qr-ronda3.pdf`. Evidencia previa citada: `Documents/mongui-qa-evidencia-2026-12-07/flujo-completo/flujo-completo-corrida-final.log`. Maven: `InventoryIntegrationTest` en el informe de Surefire (34/34).

## 17. Aceptación integral: recorrido de una familia (08/12/2026)

Recorrido real en Chrome sobre `http://localhost:4202` (sin mocks ni interceptación de API), con la base `mongui` por el puerto 5432 consultada en **solo lectura**. Por indicación del responsable se usó este entorno (4202), no el 4203 del pedido original. No se cambió código, precios existentes ni inventario; no se tocaron la mesa 1 ni los tickets 1 a 3. No hubo commit, push ni despliegue, y la caja quedó abierta.

### 17.1 Datos de la prueba

| Dato | Valor |
|---|---|
| Mesa | 6 (6 personas), libre y sin cuenta abierta; identificada con su PIN |
| Cuenta | Ticket 4 (id 4), mesero `mesero.demo` |
| Pedido | Gallina ×1 $100.000, Pescuezo ×1 $15.000, Gaseosa ×1 $5.000; total $120.000 |
| Observación | `AUD-FLUJO: sin sal, prueba de observación` en Gallina |
| Usuarios y roles | `mesero.demo` (Mesero), `cocina.demo` (Cocina), `cajero.demo` (Cajero), Administrador |
| Turno de caja | Ya existía el turno 1 (abierto el 06/12 con base $100.000). No se abrió otro |

**Desviaciones respecto al plan:** (1) Gallina, Pescuezo y "Gaseosa" no existían en la carta; se **crearon** por la interfaz con los precios pedidos (autorizado). "Gaseosa 400 ml" ($4.500) no se tocó. (2) Los tres quedaron en modo "No controlado", por lo que no hay descuento de inventario que verificar. (3) El turno ya estaba abierto, por lo que el efectivo esperado final es $259.500 y no $220.000.

### 17.2 Resultado por etapa

| Etapa | Resultado | Evidencia |
|---|---|---|
| Menú: alta de los 3 productos | **Aprobada** (activos, precios exactos) | Interfaz + SQL |
| Mesa 6 identificada con PIN y cuenta abierta | **Aprobada** (Ticket 4, mesero responsable) | Interfaz + SQL |
| Pedido: cantidades, precios, total, sin duplicados | **Aprobada** (3 líneas, $120.000) | Interfaz + SQL |
| Comanda a cocina con observación | **Aprobada** (comanda 1) | Interfaz + SQL |
| Cocina: mesa correcta, observación visible, sin precios, sin la gaseosa | **Aprobada** | Interfaz |
| Cocina: iniciar y marcar listo | **Aprobada**. El tablero no tiene paso "recibir" aparte: solo Iniciar y Marcar listo | Interfaz |
| Aviso al mesero | **Aprobada** (3 avisos en `/listos`) | Interfaz |
| Entrega de los 3 productos | **Aprobada**. La gaseosa (venta directa) queda en Listo y requiere entrega manual | Interfaz + SQL |
| Solicitud de cierre; bloqueo de nuevos platos | **Aprobada** (desaparece "Agregar platos") | Interfaz |
| Cobro en efectivo $150.000, cambio $30.000 | **Aprobada** | Interfaz + SQL |
| Cuenta cerrada y mesa libre | **Aprobada** (`CLOSED`, sin cuenta abierta en la mesa 6) | Interfaz + SQL |
| Comprobante: datos de pago | **Aprobada** con observaciones (ver 17.4) | Interfaz + código |
| Comprobante: productos, cantidades, precios y logo | **No cumple** (ver 17.4) | Interfaz + código |
| Impresión física 80 mm | **Bloqueada**: no se usó la impresora real | n/a |

### 17.3 Base de datos y caja (solo lectura)

- Un solo pago (id 3) de $120.000, cajero `cajero.demo`, turno 1; una línea `CASH` de $120.000 con efectivo recibido $150.000 (cambio $30.000).
- Ítems de la cuenta 4: los tres en `DELIVERED`, con `ready_at` y `delivered_at`; la gaseosa con `routes_to_kitchen = false`.
- Ninguna cuenta con más de un pago, ninguna pagada sin cerrar y ninguna cerrada sin pago. La cuenta 1 (mesa 1) sigue en `PAYMENT_REQUESTED`, anterior a esta prueba.
- Inventario: 0 movimientos asociados a la cuenta 4. Existencias sin cambio (Gallina 30, Gaseosa 350 ml 10, papa 50000 en unidad base), y el saldo del libro coincide con la existencia en los tres artículos.
- Caja: base $100.000 + ventas en efectivo $159.500 (turno 1, SQL) + movimientos $0 = **$259.500**, igual a la pantalla. Antes de la prueba era $139.500, por lo que el aumento es exactamente $120.000 y no se sumaron los $150.000 recibidos.
- Informe de ventas (diciembre): efectivo $159.500, igual a la caja; incluye Gallina, Pescuezo y Gaseosa.

### 17.4 Hallazgos

| ID | Hallazgo | Severidad | Detalle |
|---|---|---|---|
| F-01 | El comprobante de pago no lista productos, cantidades ni precios | Media | `payment-receipt.html` solo itera las líneas de pago. Es el diseño actual, pero contradice el criterio de aceptación de esta prueba |
| F-02 | El comprobante se imprimió sin logo | Baja | 0 imágenes en el comprobante; dirección, teléfono y pie tampoco están configurados. No se verificó si hay un logo cargado en `/configuracion` |
| F-03 | La gaseosa de venta directa queda en Listo hasta entrega manual | Informativa | Comportamiento actual; el mesero debe marcarla entregada antes de pedir el cierre |
| F-04 | Inventario no verificado con descuento real | Informativa | Los productos de la prueba son "No controlado"; el descuento por receta no se ejercitó en este recorrido |

### 17.5 Pendientes

- Imprimir el comprobante en la impresora térmica de 80 mm y revisar el papel.
- Decidir F-01 (agregar detalle de productos al comprobante) y F-02 (cargar el logo y los datos del restaurante).
- Repetir el recorrido con un producto con control de stock o receta para validar el descuento y los movimientos `SALE`.

### 17.6 Estado final

Caja abierta (turno 1, esperado $259.500). Mesa 6 libre. Sin cambios en el código. Los datos creados se identifican por `AUD-FLUJO` (observación) y los productos Gallina, Pescuezo y Gaseosa.

## 18. Diagnóstico: comprobante incompleto e inventario por receta (08/12/2026)

Fase **solo de diagnóstico**: lectura de código y consultas SQL de solo lectura sobre `mongui` (5432). No se modificó código, el Ticket 4, la venta de $120.000, la caja abierta, los productos creados ni recetas. No se hicieron ventas, commits, push ni despliegues.

### 18.1 Comprobante: causa y cadena de datos

Cadena revisada: `GET` del comprobante (`PaymentController.receipt`) → `PaymentReceiptService.of` → `PaymentReceiptResponse` → `PaymentsService.receipt` / `payments.model.ts` (`PaymentReceipt`) → `payment-receipt.ts` y `payment-receipt.html`. La identidad del restaurante llega aparte, por `GET /restaurant-profile/identity` → `RestaurantIdentity`.

**Causa raíz de que no aparezcan productos, cantidades, precios unitarios ni subtotales:** el backend no los entrega. `PaymentReceiptResponse` es `(paymentId, ticketNumber, tableNumber, total, paidAt, lines)`, y `lines` son **líneas de pago** (`method`, `methodName`, `amount`, `reference`, `cashReceivedAmount`, `cashChange`). `PaymentReceiptService` solo lee el pago, la cuenta (para el ticket), la mesa y los nombres de los medios; nunca consulta `command_item`. Su Javadoc lo declara: "armado solo con lo guardado: número de cuenta, mesa, fecha, y por línea el medio, el valor…". Como el modelo del frontend y la plantilla se construyeron sobre ese contrato, tampoco representan productos. No es un fallo de representación: el dato no existe en la respuesta.

| # | Campo | ¿Backend lo entrega? | ¿Frontend lo representa? | Clasificación |
|---|---|---|---|---|
| 1 | Productos | **No** | No (no hay dato) | Backend no entrega |
| 2 | Cantidades | **No** | No | Backend no entrega |
| 3 | Precios unitarios | **No** | No | Backend no entrega |
| 4 | Subtotales | **No** | No | Backend no entrega |
| 5 | Total de la cuenta | Sí (`total`) | Sí (`TOTAL: $ 120.000`) | Correcto |
| 6 | Logo | Por otro endpoint (`/logo`); **no hay logo guardado** | La plantilla lo pinta solo si existe (`@if logoUrl`) | **No configurado** |
| 7 | Dirección y teléfono | Por `/identity`; **vacíos en la base** | La plantilla los pinta solo si existen | **No configurado** |
| 8 | Medio de pago | Sí (`methodName`) | Sí (`EFECTIVO`) | Correcto |
| 9 | Efectivo recibido | Sí (`cashReceivedAmount`) | Sí ($150.000) | Correcto |
| 10 | Cambio | Sí (`cashChange`) | Sí ($30.000) | Correcto |

**Verificación de la configuración actual (SQL, no suposición):** `restaurant_profile` tiene una fila con `name = 'Monguí Tierra y Sabor'`, y `address`, `phone`, `email` y `receipt_footer` vacíos y `logo_updated_at` nulo. `restaurant_logo` tiene **0 filas**. Por eso el comprobante muestra solo el nombre. El acceso no es la causa: `/identity` y `/logo` los puede leer el cajero (el cajero y el administrador reciben además dirección, teléfono y pie; el resto de roles solo el nombre).

**Comparación con el Ticket 4:** persistidos en `command_item` están Gallina ×1 a $100.000, Pescuezo ×1 a $15.000 y Gaseosa ×1 a $5.000 (todos `DELIVERED`, ninguno cancelado), con suma $120.000 igual a `payment.total`. Toda la información para el detalle existe en la base; solo falta leerla en el comprobante. El pago persistido (`payment_line`: `CASH`, 120000, recibido 150000) coincide con lo impreso.

**Límite de la evidencia:** el contenido del comprobante se leyó del DOM de la página (`.receipt`, ver sección 17) y los campos de la respuesta se determinaron por el código (`PaymentReceiptResponse`); no se capturó el JSON crudo, porque exigiría un token de sesión.

### 18.2 Hallazgos del comprobante

| ID | Hallazgo | Severidad | Tipo |
|---|---|---|---|
| F-01 | El comprobante no lista productos, cantidades, precios unitarios ni subtotales: el contrato del backend no los incluye | Media | **Defecto confirmado** (falta de funcionalidad frente a lo esperado) |
| F-02 | Sin logo, dirección, teléfono ni pie: el perfil del restaurante está vacío y no hay logo guardado. Corrige el texto de 17.4: ahora **sí** se verificó | Baja | Configuración pendiente, **no es un defecto de código** |
| F-05 | El comprobante solo lo puede leer el cajero que registró el pago (404 para cualquier otro, también el administrador) | Informativa | Diseño actual; decidir si el administrador debe poder reimprimir |

### 18.3 Inventario por receta: estado actual

**Productos aptos:** solo uno tiene control de inventario: **Sancocho de gallina** (producto 6, `DISH`, `stock_mode = RECIPE`, $29.000). Los otros 13 productos están en `NONE`.

| Insumo | Cantidad por porción | Existencias actuales | Mínimo | Porciones posibles |
|---|---|---|---|---|
| Gallina (id 2, unidad) | 1 unidad | 30 | 5 | 30 |
| papa (id 3, gramos) | 500 g | 50.000 g | 5.000 g | 100 |

El límite es la gallina (30 porciones, como muestra el menú). "Gaseosa 350 ml" (id 1, 10 unidades) existe como artículo, pero ningún producto de la carta lo usa, y no se vende ningún producto con receta aparte del sancocho. Los productos de la prueba anterior (Gallina, Pescuezo y Gaseosa) siguen en `NONE`, y no están vinculados al artículo de inventario "Gallina": comparten nombre, no stock.

**Libro de movimientos actual:** 3 movimientos `ENTRY` (compras: 10, 30 y 50.000), sin ventas. Saldo del libro = existencia en los tres artículos.

**Movimientos esperados al vender 1 sancocho** (reglas de `docs/20` D1/D2 y `docs/23`): al enviar la comanda, 2 movimientos `SALE`: Gallina −1 (saldo 29) y papa −500 (saldo 49.500), con usuario y hora, ligados a la línea (`command_item_id`).

### 18.4 Escenario recomendado para la siguiente prueba

Necesita ventas reales, así que requiere autorización. Mesa libre distinta de la 1 (por ejemplo la 2) y sin tocar el Ticket 4.

| Paso | Acción | Esperado (Gallina / papa) |
|---|---|---|
| 0 | Anotar existencias y el máximo `id` de `inventory_movement` | 30 / 50.000 g |
| 1 | Mesero abre cuenta en una mesa libre y envía **una comanda con 3 sancochos** | 27 / 48.500; 6 movimientos `SALE` (3 platos × 2 insumos) |
| 2 | Cancelar el sancocho 1 estando `PENDING` (D2) | **Se repone exactamente lo descontado:** 28 / 49.000; 2 movimientos de reversión que invierten los `SALE` originales |
| 3 | Cocina inicia el sancocho 2 y el mesero lo cancela en preparación | **No repone** (el plato ya consumió ingredientes): sigue 28 / 49.000; sin reversión |
| 4 | Cocina deja listo y se entrega el sancocho 3; solicitar cierre | Sin cambios: 28 / 49.000 |
| 5 | Cajero cobra la cuenta (1 sancocho = $29.000) | **El pago no descuenta de nuevo:** 0 movimientos nuevos; 28 / 49.000 |
| 6 | SQL de solo lectura | Saldo del libro = existencia en ambos insumos; suma de movimientos = existencia final; 0 pagos duplicados; cada reversión apunta a sus `SALE` |

Para la cuenta del mismo escenario: el precio de la venta no depende de la receta. Por claridad, usar **Nequi o transferencia** en el paso 5 deja el efectivo esperado de la caja en $259.500; el informe de ventas sí subiría $29.000. Lo anterior son precondiciones de seguridad: el escenario no cambia configuraciones, precios ni recetas, y el sancocho 1 y el 2 cancelados no generan cobro. Los nombres exactos de los tipos de movimiento (`SALE`, reversión) deben **confirmarse en la ejecución**; aquí se toman de `docs/23` y no se observaron aún en esta base.

### 18.5 Defectos confirmados y recomendaciones

**Confirmado**
1. F-01: el comprobante no detalla la venta (contrato del backend incompleto).

**No son defectos (configuración)**
2. F-02: perfil del restaurante vacío y sin logo.

**Recomendaciones (sin implementar; esperan revisión)**
1. **Backend:** agregar a `PaymentReceiptResponse` un arreglo `items` (nombre, cantidad, precio unitario, subtotal) leído de `command_item` de la cuenta, excluyendo los cancelados; el servicio debe consultarlo de la misma transacción de solo lectura. Es un cambio aditivo del contrato (campo nuevo); los clientes actuales no se rompen.
2. **Frontend:** extender `PaymentReceipt` en `payments.model.ts` y listar los ítems en `payment-receipt.html` antes del total, dentro de los 72 mm (nombre truncado o en dos líneas, cantidad × precio y subtotal). Actualizar `payment-receipt.spec.ts`, `PaymentReceiptResponseTest` y `PaymentReceiptServiceTest`, y la vista previa de `/configuracion`.
3. **Configuración (decisión del responsable):** cargar logo, dirección, teléfono y pie en `/configuracion`; no se hizo en esta fase.
4. **Decisión pendiente:** si el administrador debe poder reimprimir comprobantes de otros cajeros (F-05).
5. **Siguiente prueba:** ejecutar el escenario 18.4 y, después de los cambios del comprobante, repetir el cobro con impresión real en 80 mm.

## 19. Fase de ajustes funcionales y de experiencia (09/12/2026)

Rama `feat/fase-7-paridad-admin`, sin commit, push ni despliegue. **Estado: implementado y verificado con integración en `mongui_val_test` y E2E en Chrome real contra el entorno aislado (ver 19.7 y 19.8); pendiente solo la aceptación manual y la prueba con impresora física.** No se tocaron pagos, cuentas, turnos históricos ni datos reales; no se reinició ningún servicio.

### 19.1 Impresión de comandas (perfil MESERO)

| | |
|---|---|
| **Problema** | Al imprimir una comanda aparecía "Sonido desactivado — Activar sonido". |
| **Causa técnica** | `app-alert-banner` (avisos de plato listo y controles de sonido) vive en `<main>` del shell y no estaba en la lista de elementos ocultos de `@media print` de `styles.scss`; el resto de la página sí lleva `.no-print`, pero el shell no. |
| **Archivos** | `frontend/src/styles.scss` |
| **Solución** | En `@media print` se ocultan `app-alert-banner`, `.sound-note`, `.more-sheet` y `.more-backdrop`. En pantalla el control de sonido no cambia. |
| **Pruebas** | Vitest completo (633 OK). No hay prueba automática del CSS de impresión. |
| **Resultado** | Corrección aplicada; **verificación en Chrome con emulación de impresión pendiente (19.7)**. Impresora física no probada. |
| **Pendiente manual** | Imprimir una comanda con el sonido desactivado y comprobar que solo salen mesa, ticket, productos, cantidades, observaciones y fecha. |

### 19.2 Arqueo: validaciones (ADMIN)

| | |
|---|---|
| **Problema** | El conteo aceptaba, por API, cantidades sin tope y la entrada `quantity` no tenía restricciones declarativas; en pantalla un conteo cuyo total superaba el máximo solo fallaba en el servidor. |
| **Causa técnica** | `CashRequests.Line` solo exigía `@NotNull`; las reglas vivían en el servicio. `CashCount` (Angular) no validaba el tope del total. |
| **Archivos** | `CashRequests.java`, `CashCount` (`cash-count.ts/html`) |
| **Solución** | Backend: `@Positive` en la denominación, `@Min(0) @Max(999999999)` en la cantidad y `@NotBlank/@Min(0)/@Max` en los valores por medio. Angular: validación de enteros no negativos (ya existía), del tope del total y de los valores verificados (letras, signos, decimales, separadores, exponentes y tope). Los decimales, texto e infinitos (`1e999`) los rechaza Jackson; se comprobó con pruebas de contrato. |
| **Pruebas** | `UsersApiSecuritySliceTest`: 29 cuerpos manipulados (apertura, movimiento, arqueo, conciliación) → 400 y el servicio no se invoca. `CashServiceTest`. `arqueo-page.spec.ts`. |
| **Resultado** | Aprobado (unidad/contrato). |

### 19.3 Arqueo: conciliación por medio de pago (ADMIN)

**Cómo se configuran hoy los medios de pago (hallazgo).** Existe una tabla global `payment_method` (`code`, `name`, `active`, `is_cash`, `sort_order`), sembrada en V10 con CASH, NEQUI, DAVIPLATA, TRANSFER y CARD. `GET /api/v1/payment-methods` devuelve los **activos** a ADMIN y CASHIER por igual. **No existe un perfil de medios por cajero** ni una pantalla para administrar los medios (E7-7 quedó fuera). Por eso la disponibilidad es global y no se inventó ninguna configuración por cajero: es una limitación documentada. Activar o desactivar un medio hoy se hace solo en la base de datos.

| | |
|---|---|
| **Problema** | El arqueo solo conciliaba efectivo; las ventas por Nequi, Daviplata, etc. no se podían contrastar con lo que muestra cada medio. |
| **Causa técnica** | No existía el concepto de "valor verificado" por medio. `CashSessionRepository` solo sumaba líneas de pago con `is_cash`. |
| **Archivos** | `V18__cash_method_report.sql`, `CashMethodReport`, `CashMethodReportRepository`, `CashSessionRepository`, `CashService`, `CashRequests`, `CashController`, `CashSessionResponse`; frontend `cash.model.ts`, `cash.service.ts`, `cash-count.*`, `electronic-recap.ts`, `arqueo-page.*`, `cash-history-page.*` |
| **Solución** | Tabla nueva aditiva `cash_method_report` (turno, medio, valor verificado ≥ 0, único por turno y medio). Las **ventas** por medio salen de `payment_line` (no se duplican). La respuesta del turno trae `electronic[]`: `code, name, sales, reported, difference` con `difference = verificado − ventas`; `reported`/`difference` son `null` ("sin verificar", no 0). `PUT /current/count` acepta `methodReports` opcional (ausente = no tocar; lista = reemplazar). Solo se concilian medios **activos que no son efectivo**, o inactivos que vendieron en el turno. **No cambia** la fórmula del efectivo esperado, el contado ni la diferencia de efectivo, ni los turnos históricos (sin filas = "sin verificar"). La pantalla muestra el efectivo y los medios electrónicos en bloques separados, con aviso de que no son efectivo del cajón; también en el diálogo de cierre, el resumen posterior y el detalle del historial. |
| **Decisión de diseño** | La verificación **no bloquea el cierre** (un medio sin verificar queda "sin verificar"). Hacerla obligatoria sería una regla de negocio nueva; queda como decisión del propietario. |
| **Pruebas** | `CashServiceTest` (24, 5 nuevas), `arqueo-page.spec.ts` (7 nuevas), `CashReconciliationIntegrationTest` (**escrita, no ejecutada**: bloqueada). |
| **Resultado** | Unidad/componente aprobados. SQL nativo, migración V18 y flujo HTTP real **sin ejecutar** (19.7). |
| **Pendiente manual** | Cobrar con Nequi y Daviplata en una caja de prueba y comprobar que las ventas aparecen por medio, que el efectivo esperado no cambia y que la diferencia por medio cuadra. |

### 19.4 Historial de caja con paginación (`/arqueo/historial`)

El backend **ya paginaba** (`GET /cash-sessions?page&size`, máximo 50, `Page` con total) y la pantalla ya usaba `app-pager` (anterior/siguiente, "Mostrando X–Y de N", página/total, tamaño 10/20/50, mensaje de vacío). **Defectos reales encontrados:** (1) los controles de página usaban las fechas del formulario aunque se hubieran editado sin pulsar "Consultar", así que cambiar de página podía cambiar el filtro; (2) sin protección contra solicitudes duplicadas ni respuestas atrasadas. **Solución:** las fechas aplicadas se conservan al paginar; se ignora un cambio de página mientras hay una solicitud en vuelo y se descarta una respuesta que otra más nueva reemplazó. Archivos: `cash-history-page.ts/html`. Pruebas: 2 nuevas en `cash-history-page.spec.ts` (11 en total). Nota: el selector de tamaño y los controles se ocultan cuando hay 10 resultados o menos (comportamiento compartido de `app-pager`).

### 19.5 Pedidos con paginación (`/pedidos`)

| | |
|---|---|
| **Problema** | El listado traía hasta 300 comandas y se paginaba en el navegador; con más de 300 se avisaba "acota el rango". |
| **Causa técnica** | `OrderQueryService` pedía `MAX_RESULTS + 1` filas y devolvía `truncated`; la paginación era `createPaging` (cliente). |
| **Archivos** | `OrderController`, `OrderResponse`, `OrderQueryService`, `CommandRepository` (JPQL con `countQuery`); frontend `orders.model.ts`, `orders.service.ts`, `orders-page.ts/html` |
| **Solución** | Paginación en la base: `page` (desde 0, por defecto 0), `size` (1–50, por defecto 20), respuesta con `page, size, totalElements, totalPages` (se elimina `truncated`). Orden estable `sentAt desc, id desc` (sin repetidos ni faltantes entre páginas). El filtro de estado sigue siendo `exists`, así que una comanda no se repite. Mesa < 1, página negativa o tamaño fuera de rango → 400. Frontend: filtros aplicados conservados al paginar, sin solicitudes duplicadas, página vacía tras cancelar el último plato → retrocede a la última página real, recarga de la misma página al cancelar un plato (H-01), etc. No se tocaron las reglas de preparación, entrega ni cancelación ni H-08/H-09. |
| **Contrato** | Cambia la forma de la respuesta de `GET /api/v1/orders` (se quita `truncated`, se agregan campos de paginación). El único consumidor es `/pedidos`. |
| **Pruebas** | `OrderQueryServiceTest` (14), `UsersApiSecuritySliceTest`, `orders-page.spec.ts` (20, 8 de paginación), `OrdersPaginationIntegrationTest` (**escrita, no ejecutada**). |
| **Resultado** | Unidad/componente aprobados; JPQL contra PostgreSQL sin ejecutar (19.7). |

### 19.6 Auditoría del módulo Costos (`/costos`)

Revisión de `CostingService`, `JdbcCostQueries` y `costing.model.ts` frente a los 11 puntos pedidos. **No se cambió ninguna fórmula ni política.**

| Punto | Resultado de la revisión de código | Respaldo |
|---|---|---|
| Costo del ingrediente | Último costo **recibido** por unidad base: `unit_cost × quantity ÷ base_quantity`, sin redondeo intermedio (DECIMAL128); la unidad base viene de `base_quantity` (lo que la línea sumó al inventario), por eso kg→g, l→ml, bultos y libras (500 g) salen de la misma compra. | `CostingServiceTest` (casos kg, l, bulto de 50 kg, fracciones `$4,001/ml`) |
| Producto ↔ receta | Receta: Σ `cantidad base × costo por unidad base`; modo ITEM: `unidades por venta × costo del artículo`. | tests de receta e ITEM |
| Cantidades por porción | `RecipeLine.quantity` ya está en unidad base. | tests |
| Precio, margen, margen % | `margen = precio − costo`; `% = margen × 100 ÷ precio`, 2 decimales HALF_UP; `precio > 0` está garantizado por `ck_product_price`, no hay división por cero. | `negativeMargin`, `multiIngredientRecipe` |
| Redondeos | Cada línea se muestra a 2 decimales y el total se redondea **una vez** desde el valor sin redondear: la suma de las líneas visibles puede diferir del total en centavos (≤ 0,01 por línea). Es una observación de presentación, no un error de cálculo. | — |
| Sin receta / sin control | `NO_RECIPE` / `NOT_TRACKED`: sin costo ni margen, no se inventa. | `notTrackedAndNoRecipe` |
| Insumo sin costo | `INCOMPLETE`: costo "mínimo", sin margen, se nombra el insumo. | `incompleteRecipe`, `ingredientWithoutPurchases` |
| Actualización tras compras | No hay copia del costo: se recalcula en cada consulta desde la última compra `RECEIVED` (por `received_at`, luego `id`); una compra recibida cambia al instante todos los platos que usan el insumo. Es la decisión D-3 (último costo, no promedio). | `lastPurchaseWins`; verificado con API/SQL en 3.7 |

**Observaciones (sin defecto comprobado):** (a) la sección 3.7 describe el costo como `subtotal ÷ base_quantity`, pero el código usa `unit_cost × quantity ÷ base_quantity` (sin redondear el subtotal); difieren solo si la cantidad comprada es fraccionaria (p. ej. 0,333 × 100). Corregir la redacción, no el código. (b) `purchase_line` con `base_quantity` nulo (histórico) se trata como "sin costo". **No se encontraron defectos comprobados**, por lo que no hay pasos de reproducción ni correcciones. **El contraste con cálculos independientes sobre datos de PostgreSQL no se ejecutó en esta ronda** (19.7); lo vigente es la validación de 3.7 (API + SQL, 08/12/2026).

### 19.7 Pruebas: aprobadas, fallidas y bloqueadas

| Prueba | Resultado |
|---|---|
| Backend `./mvnw test` | **728 ejecutadas, 0 fallos, 249 omitidas** (las de integración se omiten sin `DB_TEST_URL`) |
| Frontend Vitest | **633/633 OK** (57 archivos) |
| Build de producción Angular | **OK** (advertencia previa de presupuesto en `shell.scss`, no relacionada) |
| Backend `./mvnw verify` en `mongui_val_test` (clúster aislado 5433, V1–V18 aplicadas) | **731 ejecutadas, 0 fallos, 0 errores, 0 omitidas**; las 249 de integración ya corren (incluye `CashReconciliationIntegrationTest` y `OrdersPaginationIntegrationTest`). No se repite sobre la base sembrada porque las pruebas truncan las tablas. |
| E2E Playwright con Chrome instalado 158 (`channel: chrome`), sin mocks ni interceptación, contra frontend 4203 → backend 8092 → `mongui_val_test` | Ver 19.8: impresión, arqueo, historial, pedidos y costos a 360/390/768/1024/1280 px, sin desborde horizontal. |
| Contraste de Costos con PostgreSQL | **Aprobado** (19.8). |

### 19.8 Evidencia E2E real (Chrome instalado vía Playwright, 09/12/2026)

Navegador: Google Chrome 158.0.8127.108 local (Playwright `channel: chrome`). El navegador remoto "Browser 1" no podía abrir `localhost` y se descartó. Sin mocks ni `page.route`: todas las llamadas llegaron al backend 8092 y a `mongui_val_test`. Capturas en `scratchpad/qa/evidence/` (fuera del repositorio).

- **Impresión (emulación `media=print`, 5 anchos):** en pantalla "Sonido desactivado / Activar sonido" sigue visible; en impresión quedan ocultos sonido, banner, menú lateral, barra superior y navegación, y solo se imprime la comanda elegida (mesa, ticket, `1 x Jugo`, `OBS: nota 25`). **Limitación:** no se verificó impresora física ni diálogo nativo de impresión.
- **Arqueo:** efectivo esperado 170.000 (base 100.000 + efectivo 70.000; las electrónicas no se suman). Ventas por medio: Nequi 40.000, Daviplata 20.000, Tarjeta 15.000, Transferencia 0. Inválidos (negativos, letras, decimales, `1e3`, comas, excesivos) bloquean el guardado sin ninguna solicitud `PUT`. Valores verificados Nequi 39.000 (dif. −1.000) y Daviplata 20.000 (dif. 0) se guardan, persisten tras recargar; Tarjeta/Transferencia quedan "Sin verificar"; vaciar un campo lo deja sin verificar. Doble clic genera una sola solicitud. La conciliación no es obligatoria y el turno no se cerró.
- **Historial de caja (24 turnos):** 20 + 4 con tamaño 20, 10+10+4 con tamaño 10, 24 con tamaño 50; sin duplicados, orden descendente estable; Anterior/Siguiente deshabilitados en los extremos; filtros por fecha, mensaje vacío, rango invertido con error; al paginar se conservan las fechas aplicadas.
- **Pedidos (29 comandas = 25 de la mesa 3 + 4 de ventas):** `page`/`size` viajan al backend; 20+9, 10 por página (3 páginas), sin duplicados; filtros mesa 3 → 25, mesa 1 → 2, estado READY → 25, DELIVERED → 4, CANCELLED → vacío con mensaje; mesa "abc" con error.
- **Costos (UI = cálculo manual = SQL independiente):** Tortilla de papa costo 2.170, margen 9.830 (81,92 %); Huevos fritos 1.360 / 7.640 (84,89 %); Papas fritas "Incompleto", mínimo 1.000 (papa 250×2,4=600 + aceite 40×10=400), la sal (2 g) sin compras figura "Sin costo" y no se inventa valor, sin margen; Plato con sal mínimo 400 incompleto. Los valores iniciales eran 2.145/1.350/960; subieron al recibir una compra de aceite (1 L a 10.000 → 10 por ml), lo que confirma la actualización tras compras. Sin defectos.
- **Responsive:** sin desborde horizontal a 360, 390, 768, 1024 y 1280 px en arqueo, historial, pedidos y costos.
- **Hallazgos de entorno:** `FirstAdminInitializer` solo corre con perfil `prod`; las pruebas de integración dejan datos residuales y vacían `payment_method` (hubo que reinsertar los 5 medios en la base de QA).
