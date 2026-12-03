# ORIGIN · Procedencia del código reutilizado

Este repositorio es independiente y arranca con historial limpio. Parte de su base técnica proviene de **La Cava** (proyecto hermano, mismo titular). Este archivo es el registro de esa procedencia. Se actualiza en cada fase de extracción.

## Origen

| Dato | Valor |
|---|---|
| Repositorio de origen | `la-cava-app` (local, solo lectura; no se modifica) |
| Rama y commit base | `origin/main` en `32c6b7751de9eb3a9b30109eaf3c32c6a483f913` (`32c6b77`, PR #17, 2026-12-01) |
| Cómo se extrae | `git archive 32c6b77 <rutas>`: sin checkout y sin tocar el repositorio de origen. Los fines de línea se normalizan a LF al versionar (`.gitattributes`); la huella SHA-256 corresponde al archivo de origen |
| Historial heredado | Ninguno. Se copian archivos, no commits |
| Licencia | Por definir para este repositorio (La Cava no tiene `LICENSE`) |
| Fecha de la Fase 0 | 2026-12-03 |

El `main` local de La Cava estaba 25 commits atrás de `origin/main`: **no es el origen**. Tampoco lo son las ramas `docs/manual-usuario` (`fa45562`, solo documentación) ni `feat/lcv-insumos-recetas` (sin integrar).

## Reglas de extracción

1. Solo se toma lo que figura en el plan de `docs/16-auditoria-reutilizacion-la-cava.md`.
2. Nunca se copian secretos ni configuración local: `application-local.yml`, `.env`, `deploy/out/`, ni valores de `.mcp.json`.
3. La demo (`demo/restaurante-demo.html`) es **referencia funcional y visual**, no código de producción.
4. El baseline de base de datos es **nuevo**. Las migraciones V1-V16 de La Cava quedan como referencia, no se copian.
5. Cada ruta reutilizada se registra aquí con su huella SHA-256 del archivo de origen.
6. Antes de cada commit se ejecutan las verificaciones de la fase.

## Fase 0 · Rutas tomadas de La Cava

| Ruta en este repo | Ruta de origen (`32c6b77`) | Tratamiento | SHA-256 del archivo de origen |
|---|---|---|---|
| `backend/mvnw` | `backend/mvnw` | Idéntico | `cae96cef89ebea3531221f4ae17c23cf8edf67d00eae8306d4186ae1bbed4d02` |
| `backend/mvnw.cmd` | `backend/mvnw.cmd` | Idéntico | `46eedb8419bd14fe70d5bb2916d7b6f51806e51b39d5b76a42610384ca929c1c` |
| `backend/.mvn/wrapper/maven-wrapper.properties` | `backend/.mvn/wrapper/maven-wrapper.properties` | Idéntico, con fin de línea normalizado a LF | `22c94fba2c701bde2c992d7b5686570a71aa77063fb9cdcf54a7c02ee9f00090` |
| `.gitignore` | `.gitignore`, `backend/.gitignore`, `frontend/.gitignore` | **Consolidado** en un solo archivo (los tres repetían `.env`, `target/`, `node_modules`, `dist`, `.angular`). Se quitó la regla `.*/` y su excepción `!.mvn/`; se agregaron reglas explícitas para secretos y herramientas locales | — |
| `.editorconfig` | `.editorconfig`, `frontend/.editorconfig` | **Consolidado**: el de `frontend/` solo añadía comillas simples en `.ts` | — |
| `.gitattributes` | `backend/.gitattributes` | Ampliado a la raíz (fin de línea LF salvo `*.cmd`) | — |

No se copió código de aplicación en esta fase.

## Fase 0 · Documentos propios

`docs/01` a `docs/16` y `demo/restaurante-demo.html` provienen del repositorio de diseño `restaurante-app` (autoría propia de Monguí), no de La Cava. Los documentos `12`, `13`, `14`, `15` y `16` mencionan a La Cava de forma intencional: son la comparación y la auditoría que justifican este traspaso.

## Excluido de forma explícita

| Qué | Motivo |
|---|---|
| `backend/src/main/resources/application-local.yml` | Está versionado en La Cava y tiene cambios locales; configuración local protegida |
| `backend/.env`, cualquier `.env` real | Secretos |
| `deploy/out/` (incluye un `tar.gz` de 75 MB) | Artefactos generados |
| `.mcp.json` | Tiene un campo `env` sin revisar; se revisa a mano antes de reutilizar |
| `.claude/`, `.atl/` | Configuración local de agentes; `lacava-design` y los agentes son específicos de La Cava |
| `docs/manual-usuario/`, `docs/la_cava_inventario_fase1_demo_historial_actualizada.html` | Binarios y material específico de La Cava |
| `docs/10-validacion-t5-inventario-fase1.md` | Contiene rutas locales con nombre de usuario |
| Migraciones `V1`-`V16`, `seed/carta.json`, `LocalDataSeeder`, `MenuInitializer` | Baseline nuevo; carta y claves de La Cava |
| Lotes/FEFO/vencimientos, temporadas, cuentas de cliente (TAB), recetas | Fuera del alcance de Monguí (`docs/13` y `docs/14`) |

## Pendiente de extraer (fases siguientes)

Fase 1: `shared` (error, seguridad, idempotencia, CSV), `auth`, `users`, frontend `core/` y `shared/`. Fase 2: menú y categorías, mesas con QR/PIN/pase. Las fases 3 en adelante esperan decisiones del dueño (`docs/14` §5).
