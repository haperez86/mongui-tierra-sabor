# Fase 1 · Base técnica (shared, auth, users, frontend core/shared, responsive)

Objetivo: extraer de La Cava `32c6b77` la base técnica de Monguí, mobile-first. Rama `feat/fase-1-base-tecnica`. Entrega: commits locales, sin push. Pruebas: JUnit 5 (backend), Vitest (frontend), Playwright con Chrome del sistema (responsive). Espejo Engram: **pendiente** (el servidor `engram` no conectó en esta sesión).

## Specs

- **S1** Alcance estricto de la Fase 1: `shared` (error, seguridad, idempotencia, CSV), `auth`, `users`; migraciones nuevas V1-V2; frontend `core/` y `shared/` con el tema de Monguí. No avanzar a la Fase 2 (menú, mesas, QR) sin aprobación.
- **S2** "Mantén el proyecto independiente de La Cava. No modifiques el repositorio original". La Cava solo se lee con `git archive`/`git show` sobre `32c6b77`.
- **S3** "Usa el demo restaurante-demo.html y la documentación como referencia funcional y visual, no como código de producción. No copies secretos ni configuraciones locales."
- **S4** Baseline de base de datos nuevo (no copiar V1-V16). V1 `app_user`, V2 `idempotency_key`.
- **S5** Procedencia de cada ruta reutilizada en `ORIGIN.md` (huella SHA-256 del archivo de origen).
- **S6** No cambiar versiones de Java 21, Spring Boot 4.1.3 ni Angular 22.3 / TypeScript 6.0 / Vitest 5. Toda dependencia nueva se justifica por escrito.
- **S7** Roles ADMIN, CASHIER, WAITER, KITCHEN. Reglas de usuario según `docs/04` y `docs/14` (usuario 3-30, nombre ≤ 80; el administrador no se autodesactiva).
- **S8** "La aplicación debe ser mobile-first o, como mínimo, estar diseñada para adaptarse correctamente a celulares, tabletas y escritorio."
- **S9** "La interfaz debe funcionar correctamente desde celulares de 360 px de ancho."
- **S10** "El menú lateral debe adaptarse a pantallas pequeñas, por ejemplo, mediante un menú desplegable o drawer."
- **S11** "Las tablas, formularios, tarjetas y módulos deben reorganizarse para evitar desbordamientos horizontales."
- **S12** "Los botones y controles deben tener un tamaño cómodo para interacción táctil." (mínimo 44 × 44 px)
- **S13** "Los formularios de órdenes, pagos, caja e inventario deben ser fáciles de utilizar desde un celular." En la Fase 1 se entregan los patrones y componentes base (formulario, diálogo, tabla→tarjetas) que esos formularios usarán.
- **S14** "No debe perderse ninguna funcionalidad al cambiar de resolución."
- **S15** "Mantén una experiencia visual consistente con el demo de Monguí." (crema, terracota, café, verde oliva, amarillo maíz)
- **S16** "Valida el diseño en estos tamaños como mínimo: 360 px, 390 px, 768 px y escritorio." "No basta con que la página se reduzca de tamaño: debe reorganizar su distribución y seguir siendo usable. Incluye las validaciones responsive en las pruebas de la Fase 1 y reporta cualquier limitación."
- **S17** Entrega final: archivos creados o modificados, decisiones técnicas, resultado de compilación y pruebas, riesgos o decisiones pendientes. "No hagas push ni publiques el repositorio."

## Tasks

| ID | Specs | Ruta | Estado | Commit |
|---|---|---|---|---|
| T1 | S1-S7 | delegada (escritor backend: `backend/`) | hecho: verify OK, 78 pruebas (40 ejecutadas, 38 de integración omitidas sin BD), 0 fallos | ver commit backend |
| T2 | S1-S3, S5-S6, S8-S16 | delegada (escritor frontend: `frontend/`) | hecho: build OK, 88 pruebas Vitest, 54 e2e OK (2 omitidas por diseño) | ver commit frontend |
| T3 | S4-S5, S16-S17 | inline (integración, verificación, `ORIGIN.md`, docs) | hecho | ver commit docs |

Route declaration: T1 y T2 son dos unidades independientes de comportamiento con superficies de edición disjuntas (`backend/` y `frontend/`), cada una de varios cientos de líneas: Writer trigger (a), lanzadas juntas. El padre es dueño de git, `ORIGIN.md` y este documento.

## Log

- **L1** (2026-12-03, usuario): "Puedes comenzar la Fase 1, respetando estrictamente su alcance. Mantén el proyecto independiente de La Cava. No modifiques el repositorio original ni avances a la Fase 2 sin mi aprobación. Usa el demo restaurante-demo.html y la documentación como referencia funcional y visual, no como código de producción. No copies secretos ni configuraciones locales. Al terminar la Fase 1, ejecuta las verificaciones y pruebas correspondientes y entrégame: archivos creados o modificados; decisiones técnicas tomadas; resultado de compilación y pruebas; riesgos o decisiones pendientes. No hagas push ni publiques el repositorio."
- **L2** (2026-12-03, usuario): "Además, durante la Fase 1 debes prestar especial atención al diseño responsive y a la adaptación para dispositivos móviles. [...] Requisitos importantes: celulares de 360 px; menú lateral como drawer; tablas, formularios, tarjetas y módulos sin desbordamientos horizontales; botones y controles cómodos al tacto; formularios de órdenes, pagos, caja e inventario fáciles de usar desde un celular; no perder funcionalidad al cambiar de resolución; experiencia visual consistente con el demo. Valida el diseño en 360 px, 390 px, 768 px y escritorio. [...] Incluye las validaciones responsive en las pruebas de la Fase 1 y reporta cualquier limitación."
- **L3** Entorno: Node 24.19, npm 11.17, Java 21.0.13 (Temurin), Maven 3.10.1 por wrapper. PostgreSQL local escucha en 5432; no hay `psql` en el PATH y no se tienen credenciales (no se leen las de La Cava). Las pruebas de integración leerán `DB_TEST_URL`, `DB_USER` y `DB_PASSWORD` del entorno y se omiten si faltan.
- **L4** Decisiones del padre: puertos de desarrollo 8082 (backend) y 4202 (frontend) para no chocar con La Cava (8081/4201); paquete base `co.mongui.gestion`; emisor JWT `mongui`; vista de usuarios incluida en el frontend como vehículo real del patrón tabla→tarjetas y formulario (se señala como ampliación mínima de alcance).
- **L5** (2026-12-03, usuario): "Fase 1 aprobada con observaciones. No avances todavía a la Fase 2. [...] Voy a preparar una base de pruebas independiente llamada mongui_test y configurar localmente DB_TEST_URL, DB_USER y DB_PASSWORD. No compartas ni solicites credenciales por el chat." Decisiones de interfaz: "Mantener una ruta /inicio, con contenido y acciones diferenciadas por rol"; logo sin texto duplicado; "Mantener la pantalla de usuarios por ahora; su alcance es separable."
- **L6** (2026-12-03, usuario): "Apruebo implementar los dos arreglos antes de ejecutar las pruebas de integración." (autorización por ruta antes de la validación; purga de idempotencia de 24 h con índice en V2 solo si V2 no se aplicó en ninguna base persistente); bloqueo de login en memoria (D9) documentado y rate limiting de nginx como requisito de despliegue. "Cuando configuremos PostgreSQL de pruebas, ejecuta ./mvnw clean verify completo y confirma que las 38 pruebas de integración se ejecuten, sin quedar omitidas. No hagas push ni publiques el repositorio."
- **L7** Estado al cierre de la sesión 1 (2026-12-03). Commits en la rama `feat/fase-1-base-tecnica` sobre la base `4113d1d`: `a097f95` backend, `aa7c125` frontend, `5af10d1` docs, `1158a8e` pruebas de seguridad, `658598b` inicio por rol y logo, `472b3c8` autorización por ruta, `67551ba` purga de idempotencia (V2 con índice), `8fc8be3` docs/17. Resultados: backend `./mvnw clean verify` 113 pruebas, 0 fallos, 43 omitidas (todas de integración, sin `DB_TEST_URL`); frontend 93 pruebas Vitest, build sin avisos, 54 e2e (2 omitidas por diseño).
- **L8** Pendiente al cierre: (1) las 43 pruebas de integración no se han ejecutado nunca (las 4 de purga y la de `current_database()` son nuevas y pueden necesitar ajustes con PostgreSQL real); (2) `backend/.env.example` no existe porque los permisos bloquearon su creación (los nombres de variables están en el README); (3) `gentle-ai` no ejecutable, sin evaluación nativa de riesgo; (4) V2 modificada sin poder confirmar contra las bases del usuario que no se aplicó (indicios: V2 nació hoy, las pruebas de integración siempre se omitieron, no hay DB_URL en el entorno); (5) el espejo de Engram sigue pendiente porque el servidor `engram` no conecta (`uv_spawn`). Fase 2 NO autorizada.
- **L9** Validación de integración (2026-12-03, sesión 2). PostgreSQL 17 en 5432; base `mongui_test` con dueño `mongui_test_user` (solo LOGIN); no se tocaron otras bases. Bug corregido en `TestFlywayConfig`: `flyway.getConfiguration().getUrl()` devuelve null en Spring Boot 4.1.3 / Flyway 11, por lo que la barrera abortaba con "La base configurada no coincide con DB_TEST_URL"; ahora lee `spring.datasource.url` del entorno (misma fuente que `IntegrationTest.truncateTables()`). Commit `8ca0e28` (`fix(test): valida DB_TEST_URL desde el entorno`). Resultado: `./mvnw clean verify` BUILD SUCCESS, 116 pruebas, 0 fallos, 0 errores, 0 omitidas (46 de integración contra `mongui_test`). Pendiente L8(1) resuelto. Siguen abiertos L8(2)-(5); Maven emite un aviso 401 no bloqueante de flyway-community-db-support. Sin push; Fase 2 NO autorizada.

