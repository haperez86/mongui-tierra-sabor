# Monguí · Tierra y Sabor

Sistema de gestión para restaurante: mesas con QR, pedidos y estados por plato, cocina, cobro con pago combinado, caja, arqueo, inventario por producto e informes. Roles: administrador, mesero, preparación y cajero.

**Estado: Fase 0 (base del repositorio).** Todavía no hay backend ni frontend; el trabajo avanza por fases (ver `docs/16`).

## Qué hay

| Ruta | Contenido |
|---|---|
| `docs/` | Diseño, decisiones, comparación con La Cava y auditoría de reutilización (`01` a `16`) |
| `demo/restaurante-demo.html` | Demo de un solo archivo: **referencia funcional y visual**, no código de producción. `?selftest=1` ejecuta sus comprobaciones |
| `backend/` | Solo el Maven Wrapper por ahora (Java 21, Spring Boot 4.1.3 en la Fase 1) |
| `ORIGIN.md` | Procedencia del código reutilizado de La Cava |

## Reglas del repositorio

- Historial limpio e independiente. No hay remoto configurado.
- Sin secretos: `.env` y `application-local.yml` están ignorados; solo se versionan archivos `*.example`.
- Las reglas marcadas como propuesta en `docs/08` no son decisiones hasta que las confirme el dueño.
