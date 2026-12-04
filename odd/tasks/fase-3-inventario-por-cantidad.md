# Fase 3 — Inventario por cantidad (re-modelado: inventario maestro, menú independiente)
Objetivo: inventario como catálogo maestro de artículos; el menú vincula productos a artículos de forma opcional. Rama `feat/fase-3-inventario` (desde `4ae2346`). Entrega: sin commits hasta la revisión del usuario; sin push. Runner: `./mvnw.cmd` (backend, SOLO contra `mongui_test`), Vitest y Playwright (frontend). V6 intacta; cambios en V7 aditiva. No aplicar V7 en `mongui` ni reiniciar el backend de desarrollo sin autorización explícita.

## Specs
- S1: "Cantidades enteras y unidad como etiqueta libre." (ahora con unidad base entera, ver S13)
- S2: "ADJUSTMENT recibe el conteo físico absoluto y registra el delta."
- S3: "Producto inactivo bloquea ENTRY y EXIT, pero permite ADJUSTMENT." (re-modelado: aplica al ARTÍCULO inactivo, ver S14)
- S4: "Idempotency-Key opcional en POST /movements."
- S5: "No incluir stock mínimo ni alertas."
- S6: "Mantén la migración V6 exclusivamente aditiva. No modifiques ni destruyas datos existentes."
- S7: "Ejecuta pruebas backend contra mongui_test, nunca contra mongui_dev."
- S8: "Implementa y verifica la concurrencia, incluida la prueba de mutación sin FOR UPDATE."
- S9: "Mantén SALE, SALE_REVERSAL y el descuento automático fuera de esta fase."
- S10: Existencias nunca negativas, historial inmutable con fecha/usuario/cantidad, motivo obligatorio en ajustes, UI responsive, roles no autorizados no modifican nada, cocina sin precio y sin existencias.
- S11: "No agregues dependencias sin autorización. No hagas push. No hagas commit todavía. No avances a la Fase 4."
- S12 (alcance, 2026-12-04): "El inventario será el catálogo maestro de artículos e insumos, con nombre, tipo, unidad, estado, existencias y movimientos." "El menú será un módulo independiente que utilizará artículos del inventario mediante una vinculación opcional." "Un artículo puede existir en inventario sin estar publicado en el menú." "Un producto del menú puede vincularse a un artículo de inventario y definir cuántas unidades se descuentan por venta." "La publicación o retiro de un producto del menú no debe bloquear las entradas ni salidas del inventario." "Los productos del menú sin vinculación podrán continuar vendiéndose sin descuento automático, identificados como no controlados."
- S13 (unidades base): UNIT, GRAM y MILLILITER. Cantidades enteras en la unidad base del artículo. `unit_type` se puede cambiar solo si el artículo no tiene movimientos (409 `UNIT_TYPE_LOCKED`). Para GRAM y MILLILITER la etiqueta es fija (`g`, `ml`); para UNIT es libre (≤ 20). Topes: 1 000 000 por movimiento, 1 000 000 000 en existencia.
- S14: Artículo inactivo (`inventory_item.active = false`) bloquea ENTRY y EXIT (409 `ITEM_INACTIVE`) y admite ADJUSTMENT. Publicar o retirar un producto del menú NO afecta movimientos.
- S15 (tablas, V7 aditiva, V6 intacta): `inventory_item` gana `name` (único sin distinguir mayúsculas), `item_type` (BEVERAGE, INGREDIENT, SUPPLY, OTHER), `unit_type`, `active`; `product_id` pasa a nullable y queda deprecado. `product` gana `inventory_item_id` (nullable, FK) y `units_per_sale` (entero > 0, por defecto 1). `track_stock` y `product_id` NO se eliminan; `track_stock` deja de leerse y escribirse. `inventory_movement` sin cambios.
- S16 (API, todo ADMIN, bajo /api/v1/inventory): `GET /items?type=&active=`; `POST /items {name,itemType,unitType,unit}` (201; nace en 0; 409 `DUPLICATE`); `PATCH /items/{id}`; `PATCH /items/{id}/active {active}`; `POST /items/{id}/movements {type,quantity,reason}` (`Idempotency-Key` opcional); `GET /movements?itemId=&from=&to=&page=&size=`; `GET /product-links`; `PUT /product-links/{productId} {inventoryItemId,unitsPerSale}`; `DELETE /product-links/{productId}` (204). Se eliminan `GET /inventory`, `PUT /inventory/{productId}/control` y las rutas de movimientos por producto. Los DTO de producto (todos los roles) NO cambian.
- S17 (vinculación): un artículo puede alimentar varios productos; aplica a DIRECT y DISH; solo a artículos activos (409 `ITEM_INACTIVE`); `unitsPerSale` ≥ 1 (422); desvincular deja el producto "no controlado" y conserva artículo e historial.
- S18 (fuera de alcance): "No implementes recetas ni descuento automático de ventas; eso queda para Fase 4." No eliminar `product_id` ni `track_stock`.
- S19 (verificación): "Antes de finalizar, valida que la migración no falle por nombres duplicados que puedan entrar en conflicto con el índice único. Si encuentras duplicados, detente y presenta el diagnóstico; no elimines ni renombres datos automáticamente."

## Contrato de respuestas (referencia para frontend y backend)
- Artículo: `{id, name, itemType, unitType, unit, active, quantityOnHand, linkedProductCount}`.
- Movimiento: `{id, itemId, itemName, type, quantityChange, quantityAfter, reason, userId, userName, createdAt}`; el historial pagina como `{content, page, size, totalElements, totalPages}`.
- Vinculación: `{productId, productName, inventoryItemId, inventoryItemName, unitsPerSale}`.
- Errores `ProblemDetail` con `code`: `DUPLICATE`, `ITEM_INACTIVE`, `UNIT_TYPE_LOCKED`, `INSUFFICIENT_STOCK`; reglas de cantidad y motivo en 422; tipo inválido o cantidad nula/decimal en 400.

## Tasks
- [x] T1-T10 Fase 3 original (inventario por producto con `track_stock`): backend, frontend, pruebas, docs, revisión independiente y correcciones M1-M3 · inline · sin commit (207 verdes)
- [x] T11 (S13-S15, S19) Migración V7 + dominio + repositorios; validación de nombres duplicados · inline
- [x] T12 (S12-S14, S16-S17) Servicio y API de artículos, movimientos, vinculaciones; seguridad · inline
- [x] T13 (S3, S8, S14, S17) Reescritura de `InventoryIntegrationTest`: artículos, vinculación, inactivos, retiro del menú, concurrencia y mutantes · inline
- [x] T14 (S12, S16, S17) Frontend: inventario de artículos, formulario de producto con vinculación, specs y e2e · delegated (writer, paralelo: superficies disjuntas con el backend)
- [x] T15 (S12) Docs: `docs/01`, `02`, `03`, `06`, `13`, `14`, `18`, `19`, README, con el cambio de alcance RC-01 a RC-03 · inline
- [x] T16 Verificación final (backend en `mongui_test`, Vitest, Playwright, build) y revisión del usuario

## Riesgo
Risk: item 4 (concurrencia: bloqueo de existencias y orden de locks producto → artículo en vinculaciones) e item 3 (contrato de API de inventario cambia, aún sin consumidores: la fase no está commiteada). V7 aditiva, sin drops (sin item 1). `gentle-ai` no es ejecutable aquí: sin evaluación nativa; verificación por mutación propia.

## Log
- L1 (2026-12-03): El usuario aprobó el plan original con seis decisiones por defecto y las condiciones S6-S11; la redacción completa está en la conversación original (transcripción).
- L2: El usuario ejecutó `./mvnw.cmd clean verify`: 204 pruebas, 0 fallos. V6 aplicada en `mongui` (base confirmada por los usuarios demo, que no existen en `mongui_test`): 11 productos, 0 con control.
- L3: Revisión independiente: APROBABLE CON OBSERVACIONES. Correcciones autorizadas M1 (`@DynamicUpdate`), M2 (aserciones por `code`), M3 (`setControl` con lock); B4, B6 y el cambio de reactivación quedaron fuera. La primera versión de las pruebas de M1 no mataba el mutante (la llamada compartía transacción con el hilo de la prueba); se movió a otro hilo. 207 verdes; mutantes a, b y c muertos.
- L4 (2026-12-04): El usuario aclaró el modelo de negocio: inventario y menú son módulos distintos; el inventario es el catálogo maestro (incluye bebidas, ingredientes e insumos) y el menú publica y vincula. Razones: el modelo previo (inventario colgado de `product`) obligaba a inventar precio y categoría para un ingrediente y hacía que retirar un producto del menú bloqueara entradas y salidas. Confirmó el cambio de alcance: RC-01, RC-02 y RC-03 (inventario por producto vendible, sin recetas, sin ingredientes) cambian; las recetas llegan en la Fase 4 o posterior. Aprobó el diseño con tres defaults: varios productos por artículo, vinculación para DIRECT y DISH, gestión bajo `/inventory/product-links`; y las unidades base UNIT, GRAM y MILLILITER.
- L5 (2026-12-04): Autorización de implementación con condiciones: V6 intacta y V7 aditiva; no eliminar `product_id` ni `track_stock`; sin recetas ni descuento; conservar historial, idempotencia, restricciones y concurrencia; pruebas solo en `mongui_test`; validar nombres duplicados antes de finalizar; no aplicar V7 en `mongui` ni reiniciar el backend de desarrollo sin autorización; sin commit ni push.

- L6 (2026-12-04) Mutantes en 34 pruebas: a (3 fallan), b (1), c (2) muertos; d (ProductLinkService.link sin bloqueo del articulo) SOBREVIVE, documentado en docs/19. Parent spot check frontend: ng build OK, Vitest 22 archivos/176 pruebas OK, Playwright 206 passed/2 skipped. T16 pendiente: suite completa del backend (falta la clave de mongui_test) y revision del usuario.
- L7 (2026-12-04) Suite completa del backend, ejecutada por el dueño contra mongui_test: Tests run: 215, Failures: 0, Errors: 0, Skipped: 0, BUILD SUCCESS. T16 cerrada salvo la revision del usuario. V7 sin aplicar en mongui; sin commits ni push (HEAD 4ae2346). Mirror de Engram pendiente de autorizacion.
- L8 (2026-12-04) Auditoria de solo lectura, conteo aceptado por el dueño: 215 pruebas, 0 failures, 0 errors, 0 skipped. Desglose por clase en docs/19. Diferencia +8 sobre 207 = reescritura de InventoryIntegrationTest (+7) + V7MigrationTest (+1); es una INFERENCIA (los reportes de la corrida de 207 se borraron con clean; las demas clases suman 180). Pendientes del dueño: revision de backend/.env.example y verificacion del checksum de V6 en mongui. Sin commit ni push (HEAD 4ae2346); V7 sin aplicar; mirror de Engram sin refrescar.
- L9 (2026-12-04) Verificaciones del dueño (reportadas por él; sin acceso mio a la base): checksum de V6 en mongui = -727103685, coincide con el calculo local; V7 sin aplicar (ultimas versiones 6, 5, 4); .env.example sin secretos (DB_PASSWORD y JWT_SECRET vacios). Hueco: falta TABLE_SECRET en .env.example, pendiente de decision; yo no puedo editar backend/ por permisos de la sesion.
- L10 (2026-12-04) El dueño agrego TABLE_SECRET= (vacia) a .env.example; el archivo lista 5 variables con las sensibles vacias (reportado por él). Sin pendientes de configuracion. Quedan: evidencia fisica de Fase 2, rotar clave de mongui_test_user, decision de commits, refresco del mirror de Engram (requiere autorizacion).
