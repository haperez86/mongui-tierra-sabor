# Proveedores y Compras (ciclo de abastecimiento)
Objective: Proveedor -> Compra -> Recepcion -> Inventario. ADMIN only. Branch: feat/fase-7-paridad-admin (HEAD 85d039b). Delivery: ask-on-risk. Runners: Maven (safe unit tests, DB_TEST_URL unset), Vitest, Playwright. NO commit/push/PR, NO DB, NO migration executed.

## Specs
S1. Proveedores: registro y edicion; identificacion tributaria opcional; contacto, telefono, correo, direccion; activar/desactivar (nunca borrar: historial); busqueda y paginacion.
S2. Compras con varias lineas de "productos o insumos": cada linea conserva producto (articulo de inventario), cantidad, unidad o presentacion, costo unitario, subtotal. Compra: proveedor, fecha, documento opcional, observaciones, total. Estados DRAFT, RECEIVED, CANCELLED.
S3. "Una compra en borrador no modifica inventario. La recepcion registra todos los movimientos en una sola transaccion. Evita dobles recepciones por reintentos."
S4. Reutilizar InventoryService, InventoryMovement, unidades/presentaciones, conversiones, control de existencias. "No confundas costo de adquisicion con precio de venta. No cambies automaticamente precios del menu."
S5. "Cada movimiento debe conservar trazabilidad de compra, proveedor, producto, cantidad, costo, usuario y fecha."
S6. Solo ADMIN. Sin N+1, paginacion de servidor. Impedir: recepciones duplicadas, cantidades negativas, costos invalidos, recepciones parciales, modificaciones de compras ya recibidas.
S7. Migracion aditiva V16 (siguiente a V15), FKs, restricciones de cantidades y costos, proteccion contra doble recepcion. No ejecutar.
S8. Frontend: menu ADMIN "Proveedores" y "Compras"; Mobile First crema/terracota; busqueda, filtros, paginacion, formularios dinamicos, confirmacion de recepcion.
S9. Pruebas: CRUD proveedores, compras multilinea, calculos, recepcion, incremento de existencias, doble recepcion, permisos 401/403, paginacion, E2E por rol.
S10. No alterar pagos ni comprobantes. No cuentas por pagar ni facturacion electronica. No tocar .env, backend/.env.example, backend/seed/.

## Design decisions (assumptions marked)
- Lines reference inventory_item (stock-tracked). Menu products without stock link cannot be purchased (assumption).
- Money = long COP. Subtotal = round_HALF_UP(quantity x unit_cost) (assumption); unit_cost > 0, cost per entered unit/presentation.
- Reception locks purchase row FOR UPDATE, then items in id order; RECEIVED again -> 409 ALREADY_RECEIVED; unique partial index on movement.purchase_line_id as DB guard.
- Reversal of received purchases NOT implemented (stock adjustments exist); only DRAFT can be cancelled.
- Movement gets nullable purchase_id, purchase_line_id, supplier_id, unit_cost, line_cost (additive, V16).

## Tasks
- [x] T1 (S7) V16 migration — inline
- [x] T2 (S1,S6) suppliers backend + tests — inline
- [x] T3 (S2-S6) purchases backend + inventory integration + tests — inline
- [x] T4 (S6) security 401/403 slice tests — inline
- [x] T5 (S8) frontend suppliers + purchases + nav + specs — inline
- [x] T6 (S9) e2e mock + specs + screenshots 4 sizes — inline
- [x] T7 full suites + report

## Log
L1 (2026-12-07, user): "Monguí — Implementación de Proveedores y Compras. Continúa el desarrollo de mongui-tierra-sabor. Rama: feat/fase-7-paridad-admin. Último commit: 85d039b — configuración del restaurante. Objetivo: Completar el ciclo de abastecimiento: Proveedor → Compra → Recepción → Inventario → Consumo en cocina." (full text in conversation; no commit/push/PR.)

- L2 (2026-12-07) Evidence: backend 644 run / 0 fail / 233 skipped (DB_TEST_URL unset); Vitest 572/572; Playwright full 779 passed, 10 skipped (one bottom-bar test needed test.slow(), re-run 6/6); procurement.spec 56/56. V16 NOT executed; PostgreSQL integration NOT validated. No commit/push/PR.
