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

## Fase 1 · Rutas tomadas de La Cava (backend y frontend)

Origen `32c6b77`. La tabla la genera un script que compara cada archivo nuevo contra su origen: normaliza el fin de línea a LF y, para el estado "solo cambio de paquete", aplica `co.lacava` → `co.mongui`. El SHA-256 es del contenido de origen en LF (el que guarda git). `V1__create_app_user.sql` deriva de la `V2` de La Cava y `V2__create_idempotency_key.sql` de la `V14`; ninguna migración se copió tal cual.

Estados: **idéntico** (mismo contenido), **solo cambio de paquete**, **modificado** (adaptado a Monguí: marca, reglas, responsive, tema) y **nuevo** (sin origen en La Cava).

| Ruta nueva | Ruta de origen | SHA-256 del origen (LF) | Estado |
|---|---|---|---|
| `backend/.mvn/wrapper/maven-wrapper.properties` | `backend/.mvn/wrapper/maven-wrapper.properties` | `8f4e03de0662b3efd1586f2c4f24d9acaf7af87b5a349871f91b91758a4be602` | idéntico |
| `backend/mvnw` | `backend/mvnw` | `cae96cef89ebea3531221f4ae17c23cf8edf67d00eae8306d4186ae1bbed4d02` | idéntico |
| `backend/mvnw.cmd` | `backend/mvnw.cmd` | `4a361e1374a3e5ad6d03e18e9adc0cf181ac5058ac6203b76f0ba3b456b56481` | idéntico |
| `backend/pom.xml` | `backend/pom.xml` | `e65eca9acb1d85f63a05165e21afc40ca5636c6b224b263e5cd1b2c0756b0c76` | modificado |
| `backend/src/main/java/co/mongui/gestion/GestionApplication.java` | `backend/src/main/java/co/lacava/gestion/GestionApplication.java` | `15a0ede34f9b90c843e38553908230cdb74e1810909b302eb3989c13d94fdbd3` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/auth/api/AuthController.java` | `backend/src/main/java/co/lacava/gestion/auth/api/AuthController.java` | `b59c368328600896cef3637ee6708d91fa350d6aab5a2a5d477f7eb94073db24` | modificado |
| `backend/src/main/java/co/mongui/gestion/auth/application/ActiveUserAuthenticationConverter.java` | `backend/src/main/java/co/lacava/gestion/auth/application/ActiveUserAuthenticationConverter.java` | `dbda46303b551a2772ba02956f33510c5eb7c7741800fe267306f337220cb517` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/auth/application/AuthService.java` | `backend/src/main/java/co/lacava/gestion/auth/application/AuthService.java` | `a59ae14f656a7b3c77c389600993a57d15855b23827e136fcf3473ef9d8b1c00` | modificado |
| `backend/src/main/java/co/mongui/gestion/auth/application/IssuedToken.java` | `backend/src/main/java/co/lacava/gestion/auth/application/IssuedToken.java` | `77fe5c13ef2ef98ea58564991010fd9928ca4d31786592fad0caa24fa681df40` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/auth/application/LoginAttemptService.java` | `backend/src/main/java/co/lacava/gestion/auth/application/LoginAttemptService.java` | `3ce994b54afceb06683e4c302b51fa6ed180a424c1a5f0b3415f69a4f98cdad1` | modificado |
| `backend/src/main/java/co/mongui/gestion/auth/application/TokenService.java` | `backend/src/main/java/co/lacava/gestion/auth/application/TokenService.java` | `8e69188889c2729a8a012ecc33bbe6f9924bf8a6a3fdb6ab373738e4117d85bb` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/api/HealthController.java` | `backend/src/main/java/co/lacava/gestion/shared/api/HealthController.java` | `719e0e4cf240c9f93b82b5f3713c753f251f283ebd610226a5908b9b315a9b03` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/api/LikePattern.java` | `backend/src/main/java/co/lacava/gestion/shared/api/LikePattern.java` | `55bef1c6d129567a8765e599e4890712eeab7aacbf54cccbe4bf1bf9949d74fd` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/api/PageResponse.java` | `backend/src/main/java/co/lacava/gestion/shared/api/PageResponse.java` | `f617aefa8446d38f9fa7a28de571afdbe2c68cc8725700cfa48a4d30098af352` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/config/SchedulingConfig.java` | — | — | nuevo |
| `backend/src/main/java/co/mongui/gestion/shared/config/TimeConfig.java` | `backend/src/main/java/co/lacava/gestion/shared/config/TimeConfig.java` | `5c5dd36dedead8cb13469ebcdce971e91f34ced067f9f65def86de0f44bd1717` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/csv/CsvWriter.java` | `backend/src/main/java/co/lacava/gestion/shared/csv/CsvWriter.java` | `bcac79d66848fee0aa6c24001f68953b97ab7337186c6b2cd1f265f7ae70dfab` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/error/BusinessException.java` | `backend/src/main/java/co/lacava/gestion/shared/error/BusinessException.java` | `6571c27bf7536f40d962704977bab945900628d33f2108dd43fb411d86c2a828` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/error/FieldError.java` | `backend/src/main/java/co/lacava/gestion/shared/error/FieldError.java` | `a5f14bfc88d5eade7f334aaf15fbdd695a666d8aed1a4f82de957ceea256bb3d` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/error/GlobalExceptionHandler.java` | `backend/src/main/java/co/lacava/gestion/shared/error/GlobalExceptionHandler.java` | `382fdf3d8328127ba792166bfa696efe55830d9df98712ada51cde3a6ae0de3c` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/error/InvalidFieldsException.java` | `backend/src/main/java/co/lacava/gestion/shared/error/InvalidFieldsException.java` | `b9889738ba8c8df4def21bce24ef6f22f1e2a146ecc123e30d64c9538788295f` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/error/Problems.java` | `backend/src/main/java/co/lacava/gestion/shared/error/Problems.java` | `6b86d16d2679a9c827dc9f0cebd0117f56d59550d2a25abb1d36ab797c302e0b` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/idempotency/IdempotencyPurgeJob.java` | — | — | nuevo |
| `backend/src/main/java/co/mongui/gestion/shared/idempotency/IdempotencyService.java` | `backend/src/main/java/co/lacava/gestion/shared/idempotency/IdempotencyService.java` | `4ba94211dfdfc6e42c7581fc44aa3440e4bcec75329872e4e64b1662315eaf10` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/security/AttemptLimiter.java` | `backend/src/main/java/co/lacava/gestion/shared/security/AttemptLimiter.java` | `513e97b124a6692781834adb926d39400910a59f26861f5bae02d85aaf617fb9` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/security/CurrentUser.java` | `backend/src/main/java/co/lacava/gestion/shared/security/CurrentUser.java` | `9d28856f4ecbf5e0b52683accd54268690539eeb79c0cd46191f21cc9536c760` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/security/JwtConfig.java` | `backend/src/main/java/co/lacava/gestion/shared/security/JwtConfig.java` | `292540823b4fd6914ad8bc416a59b793804d4cd12312b1353b157b3f28ddba98` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/security/JwtProperties.java` | `backend/src/main/java/co/lacava/gestion/shared/security/JwtProperties.java` | `c1a09e39561f199663f9c5d169de5f957bcf9d5825c7c0aad8f8d3fdc8968ec3` | modificado |
| `backend/src/main/java/co/mongui/gestion/shared/security/ProblemSecurityHandlers.java` | `backend/src/main/java/co/lacava/gestion/shared/security/ProblemSecurityHandlers.java` | `93b1a6bad258396711d4393b52e309cd8d4e8c1ed53f1a71d71c4347e43d3533` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/shared/security/SecurityConfig.java` | `backend/src/main/java/co/lacava/gestion/shared/security/SecurityConfig.java` | `59db5d867d87aadf7f1b6227857bc3b20ee49f8cefffc795b7f20faadc8714bf` | modificado |
| `backend/src/main/java/co/mongui/gestion/users/api/UserController.java` | `backend/src/main/java/co/lacava/gestion/users/api/UserController.java` | `7f3437443f55377672c279374ed958757ba88837b95772387a59b5f8efcdb3ab` | modificado |
| `backend/src/main/java/co/mongui/gestion/users/api/UserRequests.java` | `backend/src/main/java/co/lacava/gestion/users/api/UserRequests.java` | `d0ac3174249d1a4d29a097000da86f015a84b4ce02523d003128c7d3021589fa` | modificado |
| `backend/src/main/java/co/mongui/gestion/users/api/UserResponse.java` | `backend/src/main/java/co/lacava/gestion/users/api/UserResponse.java` | `b26c3c2ddafd79f9e47de0268a5c9203f528b1bdd20065df276d45960ed61782` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/users/api/WaiterResponse.java` | `backend/src/main/java/co/lacava/gestion/users/api/WaiterResponse.java` | `ed82acad918bcde4fbb4e8152fb70afbfd6c6cc8655cd35bbb396715a6283593` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/users/application/FirstAdminInitializer.java` | `backend/src/main/java/co/lacava/gestion/users/application/FirstAdminInitializer.java` | `7e93893f4b57f408ef2218457f6ce539feb525aed9a1dc1b9bc8c7eab96aa0bd` | modificado |
| `backend/src/main/java/co/mongui/gestion/users/application/FirstAdminProperties.java` | `backend/src/main/java/co/lacava/gestion/users/application/FirstAdminProperties.java` | `f49d8fdb961de9e6b59932e8c01ca46ea4638d38d39b767a9de4c415fe18badc` | modificado |
| `backend/src/main/java/co/mongui/gestion/users/application/UserService.java` | `backend/src/main/java/co/lacava/gestion/users/application/UserService.java` | `7eb35f768da2a2a2ec982cece7b97b19878ec32c986d133e75101cd23e877bd4` | modificado |
| `backend/src/main/java/co/mongui/gestion/users/domain/AppUser.java` | `backend/src/main/java/co/lacava/gestion/users/domain/AppUser.java` | `859daa3407b3051137f33b88adfc1805bf84f4e4a9fddcd0ef60f703d91780df` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/users/domain/Role.java` | `backend/src/main/java/co/lacava/gestion/users/domain/Role.java` | `62671da109b7e3ec1d94b1134b8331dad837718d3c604e0a7e28131808d87db7` | solo cambio de paquete |
| `backend/src/main/java/co/mongui/gestion/users/infrastructure/AppUserRepository.java` | `backend/src/main/java/co/lacava/gestion/users/infrastructure/AppUserRepository.java` | `de2f2b160cefdb584b155317348bc69973c48c678fbedb99748b7a0d99c99892` | modificado |
| `backend/src/main/resources/application-prod.yml` | `backend/src/main/resources/application-prod.yml` | `8ed97cd871a37dee3205b7cf59f535be7017e5ba064262be8e1b9a27b6ced31b` | modificado |
| `backend/src/main/resources/application.yml` | `backend/src/main/resources/application.yml` | `17b516f2eae9e993275d8a1ad9ad85480447673ee9d63c57c309fa7cd8d99dd9` | modificado |
| `backend/src/main/resources/db/migration/V1__create_app_user.sql` | `backend/src/main/resources/db/migration/V2__create_app_user.sql` | `185692a6e3c8b0af2f02ae70e4382344b58fb278c1a125ba0147393a2b1ae0ab` | modificado |
| `backend/src/main/resources/db/migration/V2__create_idempotency_key.sql` | `backend/src/main/resources/db/migration/V14__create_idempotency_key.sql` | `ecfe658d02afddf87c416132ce23711946a84b73361944614ad251124c5ee44b` | modificado |
| `backend/src/test/java/co/mongui/gestion/auth/api/AuthIntegrationTest.java` | `backend/src/test/java/co/lacava/gestion/auth/api/AuthIntegrationTest.java` | `f935cb74ef18655549967fbd401e6b6c8b3e532542e01d0ec0d0b1790dc56f08` | modificado |
| `backend/src/test/java/co/mongui/gestion/auth/application/ActiveUserAuthenticationConverterTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/auth/application/AuthServiceLoginAttemptsTest.java` | `backend/src/test/java/co/lacava/gestion/auth/application/AuthServiceLoginAttemptsTest.java` | `fc236a2abb725bc274be2e9592e4173cf04957b9200c3e3259f2f918ae1ea856` | modificado |
| `backend/src/test/java/co/mongui/gestion/auth/application/AuthServiceTimingTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/auth/application/LoginAttemptServiceTest.java` | `backend/src/test/java/co/lacava/gestion/auth/application/LoginAttemptServiceTest.java` | `a2bc4766597314e9eb39b43ed6aa3d2db72252d461c18d6cfbcf6c47165f3563` | modificado |
| `backend/src/test/java/co/mongui/gestion/auth/application/TokenServiceTest.java` | `backend/src/test/java/co/lacava/gestion/auth/application/TokenServiceTest.java` | `408d15759c7467aac37cf8afb8ce78a24ded84976abde8b1e098548f8f250678` | modificado |
| `backend/src/test/java/co/mongui/gestion/shared/config/ProdProfileTest.java` | `backend/src/test/java/co/lacava/gestion/shared/config/ProdProfileTest.java` | `2b99f0c94307d94795d7a164e9d312d2866dfdd0dec0c6437db8a0d36857d5b7` | modificado |
| `backend/src/test/java/co/mongui/gestion/shared/csv/CsvWriterTest.java` | `backend/src/test/java/co/lacava/gestion/shared/csv/CsvWriterTest.java` | `823b2e60e8fda54ee7611427c5344fe865f9616463045c46d800e18750916681` | modificado |
| `backend/src/test/java/co/mongui/gestion/shared/idempotency/IdempotencyPurgeTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/shared/idempotency/IdempotencyServiceIntegrationTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/shared/security/UsersApiSecuritySliceTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/support/IntegrationTest.java` | `backend/src/test/java/co/lacava/gestion/support/IntegrationTest.java` | `b212729359f5da5df56f4431a15e541481536132eaee3d36564564c030a566cf` | modificado |
| `backend/src/test/java/co/mongui/gestion/support/MutableTestClock.java` | `backend/src/test/java/co/lacava/gestion/support/MutableTestClock.java` | `cd74de586aeadd4bb8309b46e5d949f2c687291074852134a7c85f28b28e6abd` | solo cambio de paquete |
| `backend/src/test/java/co/mongui/gestion/support/RequiresTestDatabase.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/support/RoleProbeController.java` | `backend/src/test/java/co/lacava/gestion/support/RoleProbeController.java` | `6f949433df7f948f75947b4cf409b543d1f1efeaa0414c7c4e6da3f290749182` | modificado |
| `backend/src/test/java/co/mongui/gestion/support/TestClockConfig.java` | `backend/src/test/java/co/lacava/gestion/support/TestClockConfig.java` | `174f2aeb1bd300afcbac658787eedadde1491dd685d1217aa9563a9640d0be31` | modificado |
| `backend/src/test/java/co/mongui/gestion/support/TestDatabaseGuard.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/support/TestDatabaseGuardTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/support/TestDatabaseIsolationIntegrationTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/support/TestFlywayConfig.java` | `backend/src/test/java/co/lacava/gestion/support/TestFlywayConfig.java` | `567ffd9ef6dd5705c280bf77c7425fff0addc44750d895af24a77a85ae48f23b` | modificado |
| `backend/src/test/java/co/mongui/gestion/users/api/UserManagementIntegrationTest.java` | `backend/src/test/java/co/lacava/gestion/users/api/UserManagementIntegrationTest.java` | `5211815a4ebf7b0086de4fc588b9645c4d771e8a8a1cfd8c170318b6b7c420f8` | modificado |
| `backend/src/test/java/co/mongui/gestion/users/application/FirstAdminInitializerIntegrationTest.java` | `backend/src/test/java/co/lacava/gestion/users/application/FirstAdminInitializerIntegrationTest.java` | `0be93fe84bcfb1730683376676cebd5b881c47518fa650aa221332a45a686deb` | modificado |
| `backend/src/test/java/co/mongui/gestion/users/application/UserServiceRulesTest.java` | — | — | nuevo |
| `backend/src/test/java/co/mongui/gestion/users/application/UserServiceTest.java` | — | — | nuevo |
| `backend/src/test/resources/application-test.yml` | `backend/src/test/resources/application-test.yml` | `6d8f9411ae94e009e17aa179718cbf0e297acd4ed839a5bf0777aeb02bd9c255` | modificado |
| `frontend/.gitignore` | `frontend/.gitignore` | `6faa24d286aa308f683225069e0cbabf9146bcb584e5ea06c812a5f7478b2abd` | modificado |
| `frontend/.prettierrc` | `frontend/.prettierrc` | `8cd4a6408c3eadd007f0e8986754f4f03e6f2ea451a0181040555671491069a9` | idéntico |
| `frontend/angular.json` | `frontend/angular.json` | `c1fda2f72cd2f63abe7d34008c37a510721697f83816f8e9b2099927c70ec316` | modificado |
| `frontend/e2e/fixtures.ts` | — | — | nuevo |
| `frontend/e2e/responsive.spec.ts` | — | — | nuevo |
| `frontend/package-lock.json` | `frontend/package-lock.json` | `894059de7032207e9b9e5a8c890e541da7665cb990e11245266b2df4318c460d` | modificado |
| `frontend/package.json` | `frontend/package.json` | `6012ff15dede7cde8e2f2b7e40998813d45d0592adb4d8c818cf2e4652692a7b` | modificado |
| `frontend/playwright.config.ts` | — | — | nuevo |
| `frontend/proxy.conf.json` | `frontend/proxy.conf.json` | `963d457b27a317419c8ad2357844419bbe90a8a7197ac956dd8f56e97068e306` | modificado |
| `frontend/public/mongui-logo.png` | — | — | nuevo (extraído del demo) |
| `frontend/src/app/app.config.ts` | `frontend/src/app/app.config.ts` | `e2ebe455f8a45639bd2208d2c00b58432bba8cc636fac227da72450241fc7606` | idéntico |
| `frontend/src/app/app.routes.spec.ts` | `frontend/src/app/app.routes.spec.ts` | `5f3a60eabd435c1c547af600acb4dca7f03cf8d71f04fc6a72752935436c22b3` | modificado |
| `frontend/src/app/app.routes.ts` | `frontend/src/app/app.routes.ts` | `e57275499b8a6f5e0e61c5d2d4f081ef394e1527e742e9375e028b8e9caec746` | modificado |
| `frontend/src/app/app.spec.ts` | `frontend/src/app/app.spec.ts` | `855e71a59788c3afe8c9e01c6d6c8e89c34e59090120ff2827799f145f3df730` | idéntico |
| `frontend/src/app/app.ts` | `frontend/src/app/app.ts` | `10dd3263fe5e7e529d8981f04b2f7c953aafc77aa6a1b25010b3888afc257ab3` | idéntico |
| `frontend/src/app/core/auth/auth.guards.spec.ts` | `frontend/src/app/core/auth/auth.guards.spec.ts` | `3d1ca37400e470d8c54cdc5683fde92dfb1278be137550975b055b9af625c508` | modificado |
| `frontend/src/app/core/auth/auth.guards.ts` | `frontend/src/app/core/auth/auth.guards.ts` | `422d1db5fe441a649acb0b0ee2249cc0a9d390e542ae459df767e093381e6b5a` | modificado |
| `frontend/src/app/core/auth/auth.interceptor.spec.ts` | `frontend/src/app/core/auth/auth.interceptor.spec.ts` | `929853ca7c2f0151006cf0cf106663b912e6d402779dc95a09b85c6c06846e2e` | idéntico |
| `frontend/src/app/core/auth/auth.interceptor.ts` | `frontend/src/app/core/auth/auth.interceptor.ts` | `475647b6ffc44d4e91fc6f13f2b448062f90c5c4f98d0270f88b6b238efb224d` | idéntico |
| `frontend/src/app/core/auth/auth.service.spec.ts` | `frontend/src/app/core/auth/auth.service.spec.ts` | `434b427cb024ec23b2d590b5b287b45bb8154145ef30b12579b84417638a3ba0` | modificado |
| `frontend/src/app/core/auth/auth.service.ts` | `frontend/src/app/core/auth/auth.service.ts` | `efbd4c1863170c60a216a651a162d777df681b91264bdf506b6b989a137350d7` | modificado |
| `frontend/src/app/core/auth/role.ts` | `frontend/src/app/core/auth/role.ts` | `583c4513697af1f88fa611d1e47440b031200eb7b5374a33a5a10a607ef7ea17` | modificado |
| `frontend/src/app/core/auth/testing.ts` | `frontend/src/app/core/auth/testing.ts` | `b8e71c4e513f81d954e3bffbb074d150f395e695cbfafd0935f6134fe3298e4d` | modificado |
| `frontend/src/app/core/http/problem.ts` | `frontend/src/app/core/http/problem.ts` | `d9bee52ae6574e8d561c3a74b79db2be2c9a68ac3700a57d5e23105125ef2d68` | idéntico |
| `frontend/src/app/core/layout/breakpoints.ts` | — | — | nuevo |
| `frontend/src/app/core/layout/nav-items.spec.ts` | — | — | nuevo |
| `frontend/src/app/core/layout/nav-items.ts` | `frontend/src/app/core/layout/nav-items.ts` | `ed678cf82c8c2e5a2beffa060e0e775f52ec276a4e4d01e7ca6deedc2709a003` | modificado |
| `frontend/src/app/core/layout/shell.html` | `frontend/src/app/core/layout/shell.html` | `833b7d92ac376b3fabfdbe4a32a512dac81266f2bd281b599c5d0c93aa847a99` | modificado |
| `frontend/src/app/core/layout/shell.scss` | `frontend/src/app/core/layout/shell.scss` | `3aac66c7a9ef63ca2ec2bbd5814565d3fe4251a9cd94597a4398bd73c59923ae` | modificado |
| `frontend/src/app/core/layout/shell.spec.ts` | `frontend/src/app/core/layout/shell.spec.ts` | `0e0ef51e815d25edc2056642aa5bc8002c553c2fc3546c79f81112a184fd2ca3` | modificado |
| `frontend/src/app/core/layout/shell.ts` | `frontend/src/app/core/layout/shell.ts` | `1c36db9d137eb41ac098f1c3845a1714c94bd26f72a49493a0a818a4f44bd532` | modificado |
| `frontend/src/app/core/notifications/toast-container.scss` | `frontend/src/app/core/notifications/toast-container.scss` | `505b212faa24ad66d9a7c5b8f08f634accae63b7014070e422308e24f3f1f9a3` | modificado |
| `frontend/src/app/core/notifications/toast-container.spec.ts` | `frontend/src/app/core/notifications/toast-container.spec.ts` | `ae70b1797ff85c16d9ddc897e43301ac36a255395df6c6d918762aadfc325e99` | modificado |
| `frontend/src/app/core/notifications/toast-container.ts` | `frontend/src/app/core/notifications/toast-container.ts` | `43a8fe6b759404540f8d417d07251ca40bc74721a654b5094bea89d0b8de2a9d` | idéntico |
| `frontend/src/app/core/notifications/toast.service.spec.ts` | `frontend/src/app/core/notifications/toast.service.spec.ts` | `bcd9144fd0708b33f7cb6f17b17232d9f93d4ac892fab9731f5766a1f8577143` | idéntico |
| `frontend/src/app/core/notifications/toast.service.ts` | `frontend/src/app/core/notifications/toast.service.ts` | `414c33215783570a28129f5127f1e656e14babf5cbb5d2c2bb8687bb7d8754c3` | idéntico |
| `frontend/src/app/features/auth/login.html` | `frontend/src/app/features/auth/login.html` | `bfc6a2d27624f31c9d947d2ae06a3b8512f4dee7a95f75d3f4d88a11d1bf17aa` | modificado |
| `frontend/src/app/features/auth/login.scss` | `frontend/src/app/features/auth/login.scss` | `527a1298d4bf412b4dce96bd33162871aba6aa2a2f1404fd273e36c3fc70ffa4` | modificado |
| `frontend/src/app/features/auth/login.spec.ts` | `frontend/src/app/features/auth/login.spec.ts` | `badb5138c0666a3e5437d2cf3bd0c82f0593301f1ef04a472b9d522c6b5bb488` | modificado |
| `frontend/src/app/features/auth/login.ts` | `frontend/src/app/features/auth/login.ts` | `1c79ddb889a39f33771e6f37b5b5fc57d7a0ab23a1b901d17089f511e21d8dc8` | modificado |
| `frontend/src/app/features/home/home-page.html` | — | — | nuevo |
| `frontend/src/app/features/home/home-page.scss` | — | — | nuevo |
| `frontend/src/app/features/home/home-page.spec.ts` | — | — | nuevo |
| `frontend/src/app/features/home/home-page.ts` | — | — | nuevo |
| `frontend/src/app/features/users/password-dialog.html` | `frontend/src/app/features/users/password-dialog.html` | `552eccab68126c78eacc77c66227761e508e7f3428ce8aafeb61e4be9e8b3ef3` | modificado |
| `frontend/src/app/features/users/password-dialog.ts` | `frontend/src/app/features/users/password-dialog.ts` | `ce56ad1249bbbe8b03ff4b831bff236dbd31d119f4b607ba28cfd5627f15f5c3` | modificado |
| `frontend/src/app/features/users/user-form.html` | `frontend/src/app/features/users/user-form.html` | `fdcec37faa77134828ad585c19197e636762cc3158aff5ab4b2f65c2caf45ee1` | modificado |
| `frontend/src/app/features/users/user-form.ts` | `frontend/src/app/features/users/user-form.ts` | `25c9d39c0f1000adc9a92b44c5a3d799e3ad5319625289f2303720977989cc8f` | modificado |
| `frontend/src/app/features/users/user.model.ts` | `frontend/src/app/features/users/user.model.ts` | `62f2c82ac7a21435b41640e7257cd0f39f4cae48dc2df8ae2c26938fd9ea560a` | modificado |
| `frontend/src/app/features/users/user.service.ts` | `frontend/src/app/features/users/user.service.ts` | `84444d33f2fb0489dc2fa6b9b8adbce64448223dc3a4702e03acfd6277a76cfa` | modificado |
| `frontend/src/app/features/users/users-page.html` | `frontend/src/app/features/users/users-page.html` | `d0bbdb53e6212ab90b5e69e5eb6eb60fc2a54b7b9988c02d91dd3dd76c6611c3` | modificado |
| `frontend/src/app/features/users/users-page.scss` | `frontend/src/app/features/users/users-page.scss` | `812bc9cd6085ae073f1525506539d727be16a0823bf051dbaf443acd4592de8a` | modificado |
| `frontend/src/app/features/users/users-page.spec.ts` | `frontend/src/app/features/users/users-page.spec.ts` | `75f4b0acf71a6b89dc85a5d4d206384d07f62da9a7944014263b50bc3fe38346` | modificado |
| `frontend/src/app/features/users/users-page.ts` | `frontend/src/app/features/users/users-page.ts` | `0f7eaedf189ecc4ecf03bf19d8d6b9c05fd4df89b902d78c0eea9ab5652d269a` | modificado |
| `frontend/src/app/shared/brand/brand-logo.spec.ts` | — | — | nuevo |
| `frontend/src/app/shared/brand/brand-logo.ts` | `frontend/src/app/shared/brand/brand-logo.ts` | `cd5f00f0d81ef36dde3c3bdb91e5baf975cab7e8e2a490055024cc41e106152a` | modificado |
| `frontend/src/app/shared/dates/business-date.spec.ts` | `frontend/src/app/shared/dates/business-date.spec.ts` | `5f0dd728b8b8e3a96262a936eadee20f58f9815123b581317b348f19886870f4` | idéntico |
| `frontend/src/app/shared/dates/business-date.ts` | `frontend/src/app/shared/dates/business-date.ts` | `87145f53645e7f9ea4a5c862b3376aa6027641329cfde5897842db9494bcebb9` | idéntico |
| `frontend/src/app/shared/dialog/dialog.scss` | — | — | nuevo |
| `frontend/src/app/shared/dialog/dialog.spec.ts` | — | — | nuevo |
| `frontend/src/app/shared/dialog/dialog.ts` | — | — | nuevo |
| `frontend/src/app/shared/files/download-file.ts` | `frontend/src/app/shared/files/download-file.ts` | `dc8a810d3711402e4f449c943313f869d215598445c91e2459e234b29fce1817` | idéntico |
| `frontend/src/app/shared/http/page.ts` | `frontend/src/app/shared/http/page.ts` | `685ccff50665d745e0c81efe1aded5c3adb5be16c82b43b4093621d401a96667` | idéntico |
| `frontend/src/app/shared/icons/icon.ts` | `frontend/src/app/shared/icons/icon.ts` | `6495a163bf7aa7a0a9a39f8de6833463052c2923aa43b05b28b85fea284dfa69` | modificado |
| `frontend/src/app/shared/pagination/pagination.html` | `frontend/src/app/shared/pagination/pagination.html` | `e1a60361deda1c1e3d3688b0b3c83b3472065710a63d2b5374d6a4356c995b7b` | idéntico |
| `frontend/src/app/shared/pagination/pagination.scss` | `frontend/src/app/shared/pagination/pagination.scss` | `750b8ccb4fb45d846ed55d9c0029bef35af7a645d3326ed7cc129e69bcd27b34` | modificado |
| `frontend/src/app/shared/pagination/pagination.spec.ts` | `frontend/src/app/shared/pagination/pagination.spec.ts` | `2f36832aa4e67efa347518a579f099e8c7db4ec454530383dae1ee5877ac4ef7` | idéntico |
| `frontend/src/app/shared/pagination/pagination.ts` | `frontend/src/app/shared/pagination/pagination.ts` | `b967558698fd9cc4a02809fe7a8659b841fe5c8d591988d53123fb02e7a14c7b` | idéntico |
| `frontend/src/app/shared/pipes/cop-currency.pipe.spec.ts` | `frontend/src/app/shared/pipes/cop-currency.pipe.spec.ts` | `2210d1d0588acfed3901628791b9dc26caed5d32163193c89839f63f929fb02f` | idéntico |
| `frontend/src/app/shared/pipes/cop-currency.pipe.ts` | `frontend/src/app/shared/pipes/cop-currency.pipe.ts` | `9bc243d219e5147aa7b322ed51375aeb897e75ccf96a7cc4a9544176e43940b5` | idéntico |
| `frontend/src/app/shared/scroll-lock.spec.ts` | — | — | nuevo |
| `frontend/src/app/shared/scroll-lock.ts` | — | — | nuevo |
| `frontend/src/index.html` | `frontend/src/index.html` | `ec3e00e124a9cbcdbe9173ced75958a895ab0dab75b0e76d9bbdb944653e6a9c` | modificado |
| `frontend/src/main.ts` | `frontend/src/main.ts` | `2341253f1a947c37dfa27838951cf7e224f7abb32dff45a8d425f042b5eeed13` | idéntico |
| `frontend/src/styles.scss` | `frontend/src/styles.scss` | `87750a075a0adb8c220b39cbe6faeefeafe385e2cb9cdd85981d3af387cfb484` | modificado |
| `frontend/src/styles/_breakpoints.scss` | `frontend/src/styles/_breakpoints.scss` | `3afd60f395251251e3018526f4f2909b0d2259b1716d0235107de61db7008301` | modificado |
| `frontend/src/styles/_forms.scss` | `frontend/src/styles/_forms.scss` | `191222213fb5116195b9506b4960f5096ef12dd2b80b1a245757b07acc56652e` | modificado |
| `frontend/src/styles/_tokens.scss` | `frontend/src/styles/_tokens.scss` | `ec9253e6763d4c8b93721f0e72bebb844716c0253a9cb375c5d72137c0882e57` | modificado |
| `frontend/tsconfig.app.json` | `frontend/tsconfig.app.json` | `12e2786b56cc873a4e91f822894cc541082d16b90c0d7280aa5512469627d23f` | idéntico |
| `frontend/tsconfig.json` | `frontend/tsconfig.json` | `3c3b6c2138f0a910f5284e1d64e9fc213af2b91409fdeaf5598ff495c28f79c2` | idéntico |
| `frontend/tsconfig.spec.json` | `frontend/tsconfig.spec.json` | `958fd251a505c5d54d94d2694b8fde3d1c71aa244b522e3e053db1ac5b987dd0` | idéntico |

Omitido a propósito en la Fase 1 (llega en fases posteriores): `core/print`, SSE, `notification.service`, `waiter-bell`, `qr-scanner`, `HealthService`, `favicon.svg`, `.editorconfig` del frontend (ya consolidado en la raíz).

Dependencia nueva respecto de La Cava: `@playwright/test` (devDependency, solo para las pruebas responsive; usa el Chrome del sistema).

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

Fase 2 (hecha, sin código de La Cava): menú y categorías, mesas con QR/PIN/pase. Las fases 3 en adelante esperan decisiones del dueño (`docs/14` §5).
