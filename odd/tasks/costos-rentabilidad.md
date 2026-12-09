# Costos y Rentabilidad — Fase 1 (read-only)
Objective: ADMIN query of theoretical cost and estimated gross margin per menu product. Branch: feat/fase-7-paridad-admin. Delivery: local only, no commit/push/PR. Runner: JUnit (backend, no DB), Vitest, Playwright (mocked API).

## Specs
- S1 "Usar el último costo de compra recibida por insumo."
- S2 Cost per base unit = `unit_cost * quantity / base_quantity`, decimal precision, no premature rounding.
- S3 Theoretical cost from current recipes; modes ITEM, RECIPE, NONE.
- S4 Gross margin and margin % only when cost is COMPLETE; results marked as estimated.
- S5 States COMPLETE / INCOMPLETE / NO_RECIPE / NOT_TRACKED. INCOMPLETE: partial cost = "costo mínimo", no margin, list ingredients without cost.
- S6 GET /api/v1/costing/products (pagination, filters, sort by margin) and GET /api/v1/costing/products/{id} (per-ingredient breakdown). ADMIN only.
- S7 Frontend section "Costos" in ADMIN menu: table (desktop), cards (mobile), detail, sort by margin, filters, pagination. No low-margin alerts or traffic-light colors.
- S8 No weighted average, FIFO, historical profitability, thresholds or manual cost. No tables/migrations, no DB connection, no commit/push/PR. Do not change stock deduction, recipes, purchase costs or sale prices.

## Tasks
- [x] T1 (S1-S5) backend domain + CostingService + JdbcCostQueries — inline
- [x] T2 (S6) controller, responses, security rule, slice tests — inline
- [x] T3 (S7) frontend model/service/page/detail + Vitest — inline
- [x] T4 (S7) e2e mock + spec + nav/responsive/admin-supervision counts — inline
- [x] T5 full regression (backend unit, Vitest, build, Playwright)

## Log
- L1 (2026-12-07) User request: "Implementa la primera fase del módulo Costos y Rentabilidad, tomando como base el diagnóstico técnico ya realizado." (full spec above, decisions approved).
- L2 (2026-12-07) Evidence: backend 666 run / 0 fail / 233 skipped (DB_TEST_URL unset; CostingServiceTest 20, slice 65); Vitest 588/588; ng build OK; Playwright full 818 passed, 10 skipped, 0 failed. SQL in JdbcCostQueries (DISTINCT ON) NOT validated against PostgreSQL. No commit/push/PR.
