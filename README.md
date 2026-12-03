# Monguí · Tierra y Sabor

Sistema de gestión para restaurante: mesas con QR, pedidos y estados por plato, cocina, cobro con pago combinado, caja, arqueo, inventario por producto e informes. Roles: administrador, mesero, preparación y cajero.

**Estado: Fase 1 (base técnica).** Hay backend con `shared`, `auth` y `users`, y un frontend responsive con login, inicio por rol y usuarios. El trabajo avanza por fases (ver `docs/16`).

## Cómo ejecutar

| Qué | Comando |
|---|---|
| Backend: compilar y probar | `cd backend && ./mvnw clean verify` |
| Frontend: compilar | `cd frontend && npm ci && npm run build` |
| Frontend: pruebas unitarias | `npm test` |
| Frontend: pruebas responsive (360, 390, 768 y 1280 px; usa el Chrome del sistema) | `npm run e2e` |

Las pruebas de integración del backend necesitan PostgreSQL local y se omiten si falta `DB_TEST_URL`. Su base debe llamarse `*_test`: el código se niega a limpiar cualquier otra.

Variables de entorno del backend (solo nombres; los valores van en un `.env` local ignorado por git): `DB_URL`, `DB_USER`, `DB_PASSWORD`, `DB_TEST_URL`, `JWT_SECRET`, `TABLE_SECRET` (obligatorio, 32+ caracteres; firma QR, PIN y pase de mesa, ver `docs/18`), `ADMIN_USERNAME`, `ADMIN_FULL_NAME`, `ADMIN_PASSWORD`, `PORT` (8082 por defecto). Desarrollo: backend en 8082 y frontend en 4202.

## Qué hay

| Ruta | Contenido |
|---|---|
| `docs/` | Diseño, decisiones, comparación con La Cava y auditoría de reutilización (`01` a `17`; los límites y requisitos de despliegue están en `17`) |
| `demo/restaurante-demo.html` | Demo de un solo archivo: **referencia funcional y visual**, no código de producción. `?selftest=1` ejecuta sus comprobaciones |
| `backend/` | Spring Boot 4.1.3, Java 21: `shared`, `auth`, `users`, migraciones V1-V2 |
| `frontend/` | Angular 22: shell responsive con drawer, login, inicio y usuarios; pruebas Vitest y Playwright |
| `ORIGIN.md` | Procedencia del código reutilizado de La Cava |

## Reglas del repositorio

- Historial limpio e independiente. No hay remoto configurado.
- Sin secretos: `.env` y `application-local.yml` están ignorados; solo se versionan archivos `*.example`.
- Las reglas marcadas como propuesta en `docs/08` no son decisiones hasta que las confirme el dueño.
