# Correcciones de administrador (feat/correcciones-admin)
Objetivo: módulo ADMIN para corregir datos sin tocar la base a mano, con auditoría. Rama: feat/correcciones-admin (sale de feat/liberar-mesa). Entrega: PR sin mergear (el CI despliega solo en main). Runner: backend `./mvnw verify` (DB_TEST_URL), frontend `ng test` (vitest).

## Specs
- S1 Solo ADMIN (403 para los demás), diálogo de confirmación y motivo obligatorio. Control de concurrencia con `expectedVersion` (409 si cambió) y eventos SSE.
- S2 Liberar mesa: "no crees un alias. Se queda como fue aprobada (CASHIER sin pedidos, force solo ADMIN). Solo agrégala al menú de Correcciones para el admin."
- S3 Quitar producto: "permitido en cuentas OPEN y PAYMENT_REQUESTED, recalculando el total. No en CLOSED (para eso está anular cobro)." Opción "Devolver al inventario" (restock=true/false): "Por defecto viene marcada si el ítem no estaba listo y desmarcada si estaba READY o DELIVERED. Solo repone si hubo movimientos SALE sin reversa. Queda registrado en la auditoría." Una comanda sin ítems activos no se muestra. Avisa a cocina si aún no estaba listo.
- S4 Anular cuenta cobrada: cuenta y pago pasan a VOIDED; el pago sale de ventas y del efectivo esperado de su caja; si la caja ya está cerrada, 409 con explicación; opción de reponer stock con movimientos SALE_REVERSAL.
- S5 Anular caja: solo si no tiene pagos activos; anula la caja y sus movimientos; permite abrir una nueva.
- S6 Reiniciar datos operativos: "REINICIAR" para confirmar, no con cuentas abiertas, respaldo automático antes (pg_dump versión 18, credenciales por .pgpass o variable de entorno, nunca en argumentos; carpeta fuera de la ruta pública, permisos 600, rotación de los últimos 10, verificar espacio en disco antes). Borra cuentas, comandas, ítems, opciones de ítems, pagos y líneas, cajas, movimientos, arqueos, reportes por método, notificaciones e idempotency_key; reinicia secuencias y tickets en 1. Conserva usuarios, productos, categorías, opciones, recetas, inventario (existencias y movimientos de entrada), mesas, métodos de pago, perfil, proveedores y compras. Movimientos de venta: función SECURITY DEFINER en migración, sin desactivar el trigger; ADJUSTMENT neto por insumo; "Todo va en una transacción y al final valida que quantity_on_hand coincida con la suma de movimientos por insumo; si no coincide, se revierte todo."
- S7 Auditoría: tabla con quién, cuándo, qué, antes/después y motivo, más pantalla para consultarla. inventory_movement nunca se modifica ni se borra.
- S8 Informes, caja y ocupación ignoran lo anulado.
- S9 Runbook: "primero feat/liberar-mesa (V21) y luego feat/correcciones-admin (V22 y V23). No se mergea a main en horario de servicio, porque el CI despliega solo." pg_dump antes de migrar, script de reversa.

## API (contrato; todo `hasRole('ADMIN')`, base /api/v1/corrections)
Lecturas:
- GET /open-accounts -> [{accountId, ticketNumber, tableId, tableNumber, waiterName, status, version, total, items:[{itemId, commandSequence, productName, quantity, unitPrice, subtotal, status, restockDefault, stockDeducted}]}]
- GET /paid-accounts?limit=30 -> [{accountId, ticketNumber, tableNumber, total, paidAt, methods:[code], cashSessionId, cashSessionStatus, version, voidable, blockedReason}]
- GET /cash-sessions?limit=30 -> [{id, status, openedAt, openingAmount, activePayments, cashIn, cashOut, version, voidable, blockedReason}]
- GET /audit?page=0&size=20&kind= -> {content:[{id, kind, actorName, at, entityType, entityId, reason, before, after}], page, size, totalElements}. kind: TABLE_RELEASE, ITEM_REMOVED, ACCOUNT_VOIDED, CASH_SESSION_VOIDED, DATA_RESET. before/after son objetos JSON.
Acciones (200 con JSON corto; errores como el resto de la API, con `code`):
- POST /items/{itemId}/remove {expectedVersion (versión de la cuenta), restock, reason}
- POST /accounts/{accountId}/void {expectedVersion, restock, reason}
- POST /cash-sessions/{id}/void {expectedVersion, reason}
- POST /reset {confirmation:"REINICIAR", reason} -> {backupFile, deleted:{...}}
- Liberar mesa: el existente POST /api/v1/tables/{id}/release.
Códigos: 409 STALE_ACCOUNT / STALE_CASH_SESSION, ACCOUNT_NOT_REMOVABLE, CASH_SESSION_CLOSED (anular cobro con caja cerrada), CASH_SESSION_HAS_PAYMENTS, OPEN_ACCOUNTS_EXIST; 400 REASON_REQUIRED, CONFIRMATION_MISMATCH.
SSE nuevos: account.voided {accountId, tableId}, cash.voided {cashSessionId}, data.reset {}. La quita de producto reutiliza kds.item.cancelled.

## Tasks
- T1 V22 migración + dominio + filtros de informes/caja/ocupación (backend)
- T2 Servicios y API de correcciones 2-4 + auditoría (backend)
- T3 V23 reinicio + respaldo (backend)
- T4 Pruebas de integración backend
- T5 Frontend (escritor delegado, superficie propia)
- T6 Docs y runbook, verify, PR

## Log
L1 (usuario, original): ver mensaje inicial del usuario y la aprobación con ajustes (S2-S9 citan sus frases).
