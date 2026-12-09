# Monguí · Tierra y Sabor

Sistema de gestión para restaurante: mesas con QR, pedidos y estados por plato, cocina, cobro con pago combinado, caja, arqueo, inventario por producto e informes. Roles: administrador, mesero, preparación y cajero.

**Estado: Fase 4A (unidades de medida, presentaciones, recetas, alertas de stock mínimo y disponibilidad del menú) cerrada en el código el 2026-12-04, sin aplicar todavía a la base de desarrollo `mongui` (V7 y V8 pendientes); la Fase 4B (descuento automático por ventas) no está iniciada; la Fase 2 (menú y mesas) está cerrada en el código y falta registrar la prueba física de impresión A4 y escaneo QR (ver `docs/18`).** Hay backend con `shared`, `auth`, `users`, menú, mesas (QR, PIN y pase) e inventario maestro con unidades, presentaciones, recetas, alertas y disponibilidad, y un frontend responsive con login, inicio por rol, usuarios, menú, mesas, hoja de QR imprimible e inventario con vinculación a productos del menú (ver `docs/19` y `docs/20`). El trabajo avanza por fases (ver `docs/16`).

## Cómo ejecutar

| Qué | Comando |
|---|---|
| Backend: compilar y probar | `cd backend && ./mvnw clean verify` |
| Frontend: compilar | `cd frontend && npm ci && npm run build` |
| Frontend: pruebas unitarias | `npm test` |
| Frontend: pruebas responsive (360, 390, 768 y 1280 px; usa el Chrome del sistema) | `npm run e2e` |

Las pruebas de integración del backend necesitan PostgreSQL local y se omiten si falta `DB_TEST_URL`. Su base debe llamarse `*_test` y su usuario es `DB_TEST_USER`, distinto del de desarrollo: el código se niega a limpiar cualquier otra.

Variables de entorno del backend (solo nombres; los valores van en un `.env` local ignorado por git): `DB_URL`, `DB_USER`, `DB_PASSWORD`, `DB_TEST_URL`, `DB_TEST_USER`, `DB_TEST_PASSWORD` (las de pruebas; `DB_USER` y `DB_PASSWORD` son de desarrollo), `JWT_SECRET`, `TABLE_SECRET` (obligatorio, 32+ caracteres; firma QR, PIN y pase de mesa, ver `docs/18`), `ADMIN_USERNAME`, `ADMIN_FULL_NAME`, `ADMIN_PASSWORD`, `PORT` (8082 por defecto). Desarrollo: backend en 8082 y frontend en 4202.

## Qué hay

| Ruta | Contenido |
|---|---|
| `docs/` | Diseño, decisiones, comparación con La Cava y auditoría de reutilización (`01` a `20`; los límites y requisitos de despliegue están en `17`; el contrato de la Fase 2, en `18`; el de la Fase 3, en `19`; el de la Fase 4A, en `20`) |
| `demo/restaurante-demo.html` | Demo de un solo archivo: **referencia funcional y visual**, no código de producción. `?selftest=1` ejecuta sus comprobaciones |
| `backend/` | Spring Boot 4.1.3, Java 21: `shared`, `auth`, `users`, `menu`, `tables`, `inventory`, migraciones V1-V8 |
| `frontend/` | Angular 22: shell responsive con drawer, login, inicio, usuarios, menú, mesas, hoja de QR e inventario (artículos, presentaciones, recetas, alertas); pruebas Vitest y Playwright |
| `ORIGIN.md` | Procedencia del código reutilizado de La Cava |

## Reglas del repositorio

- Historial limpio e independiente. No hay remoto configurado.
- Sin secretos: `.env` y `application-local.yml` están ignorados; solo se versionan archivos `*.example`.
- Las reglas marcadas como propuesta en `docs/08` no son decisiones hasta que las confirme el dueño.

Instalación y operación en un servidor: `docs/22-instalacion-y-operacion.md`.
