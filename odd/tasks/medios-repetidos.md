# Medios de pago repetidos en un mismo cobro

**Objetivo:** varias personas pagan una cuenta y cada pago conserva su medio real. Rama `feat/medios-repetidos` (desde `main`, `de62aeb`). Sin commit, push, PR ni merge sin autorización (un merge a `main` despliega). Runners: `./mvnw verify` (con `DB_TEST_URL` a `mongui_test`), `npx ng test --watch=false`, `npm run build`, `npx playwright test`.

## Specs

Citas textuales del dueño.

- **S1** "Se repiten Nequi, Daviplata, Transferencia y Tarjeta. Efectivo, una sola línea. Máximo 10 líneas por cobro o abono."
- **S2** "V25: reemplaza la restricción por una que siga garantizando en la base una sola línea de efectivo por pago. No modifica datos."
- **S3** "Referencia repetida para el mismo medio en la cuenta: rechazada, también entre líneas del mismo cobro."
- **S4** "Mismo medio y valor: pide confirmación."
- **S5** "Al agregar una línea, permite elegir el medio que ya se usó, sin que el cajero tenga que cambiarlo después."
- **S6** "Comprobante, historial y detalle muestran cada línea con su valor y referencia."
- **S7** "Prueba que la versión actual de main funciona sobre la base con V25 y con cobros que ya tienen medios repetidos: caja, informes, comprobante y anulación. Si algo falla, dilo en el plan para volver atrás."
- **S8** "La primera línea sigue calculando sola lo que falta."
- **S9** "Ejecuta los 8 casos acordados más las pruebas existentes. Verifica en escritorio y a 390 px."
- **S10** "Al terminar, déjalo corriendo en local con datos de prueba, detente y avísame. Yo lo valido antes del commit."

### Casos (cuenta de $200.000)
1. "Nequi 50.000 (A1), Nequi 50.000 (B2), Nequi 60.000 (C3) y Efectivo 40.000 → cuadra y guarda 4 líneas."
2. "Referencia A1 repetida en Nequi → rechazada."
3. "Dos Nequi del mismo valor y distinta referencia → pide confirmación y permite."
4. "Lo mismo con Daviplata, Transferencia y Tarjeta."
5. "Caja: Nequi suma 160.000 y al cajón solo entran 40.000."
6. "Comprobante e historial muestran cada pago por separado."
7. "Un cobro con un solo medio sigue igual que hoy."
8. "Los abonos siguen funcionando, encendidos y apagados."

### Ajuste de la ventana de cobro

11. **S11** "A 1272 x 541 [...] se ven completas al menos una línea y parte de la siguiente. Compacta el encabezado (Total, Abonado y Saldo en una fila), aprovecha mejor el alto y pon «Quitar» junto a los campos en vez de en su propia fila."
12. **S12** "Saldo, Suma/Falta/Sobra y el botón principal siguen siempre visibles."
13. **S13** "Al agregar una línea, llevar el foco y el desplazamiento a su monto. Si hay un error en una línea, llevar a esa línea y marcarla."
14. **S14** "Revisa 1366 x 768, 1272 x 541 y 390 x 844, con 1, 4 y 10 líneas."
15. **S15** Aviso de duplicados: lista todos los posibles duplicados antes de aceptarlos.

## Tasks

- [x] **T1** (S1-S4, casos 1-5, 7, 8; inline; commit de la rama) Backend y `V25` con su reversa.
- [x] **T2** (S1, S4-S6, S8; inline; commit de la rama) Pantalla de cobro, comprobante, historial y detalle.
- [x] **T3** (S7, S9, S10; inline + verificador independiente; commit de la rama) Compatibilidad con `main`, suites, revisión visual y app local.

- [x] **T4** (S11-S15; inline; commit de la rama) Lista de duplicados, foco y marca de línea, ventana en poca altura.

## Risk

`Risk: items 1 (datos financieros y migración), 3 (la API acepta cuerpos que antes rechazaba)`.

## Log

- L1 (2026-12-28) Textual: "Apruebo la opción c) y el orden propuesto. La activación de los abonos la gestiono aparte: no la hagas tú. Empieza ahora solo con medios repetidos, en rama y PR propios". Puntos citados en S1-S7, S9 y S10; S8 y los casos vienen de la petición inicial. "Siguen vigentes todas las restricciones: sin producción ni VPS, sin commit, push, PR ni merge sin mi autorización, sin inventar resultados." La tarea del resumen de ventas espera indicación.
- L2 (2026-12-28) Pruebas: integración en rojo (14 de 15) y unitarias de pantalla en rojo (4) antes de implementar. Final: `./mvnw -o verify` 917/0; `ng test` 899/0; `npm run build` OK (avisos de presupuesto de estilos); Playwright completo 858 pasan, 10 omitidos; tras el ajuste del diálogo de anular abono, specs de correcciones y cobros 92/0 (el e2e completo no se repitió).
- L3 (2026-12-28) S7, jar y frontend de `main` (`de62aeb`) sobre la base con `V25` y cobros con medios repetidos: caja, informes, comprobante, historial, anulación y cierre de caja funcionan. Diferencias: `main` rechaza crear un cobro con medio repetido (400) y su resumen por medio cuenta pagos, no líneas. Volver atrás: revertir el PR, sin tocar el esquema. Devolver el esquema a V24 solo sin medios repetidos (`deploy/rollback/V25__...`).
- L4 (2026-12-28) A 390 px el selector de medio quedaba fuera de la vista; corregido (desplazamiento automático) con e2e.
- L5 (2026-12-28) Verificador independiente: sin bloqueantes. Corregido: valor por línea en anular abono y saldo no cobrado; pruebas de casos 6 y 8. Pendiente de decisión: una sola confirmación cubre todos los posibles duplicados del cobro y el aviso muestra solo el primero. Sin cambio: la auditoría de un abono anulado repite el nombre del medio; referencias con espacios internos cuentan como distintas (comportamiento anterior).
- L6 (2026-12-28) «has las pruebas»: los 8 casos ejecutados en pantalla sobre una segunda instancia local (base `mongui_qa`), todos pasan (una primera pasada tuvo 2 FAIL del propio script; corregido y repetidos todos). Playwright completo sobre el código final: 858 pasan, 10 omitidos.
- L7 (2026-12-28) Textual: "Autorizo commit, push de la rama y PR contra main. No autorizo el merge." La validación en pantalla del dueño (copia del 4203) es requisito para el merge; el resumen de ventas no empieza todavía.
- L8 (2026-12-28) Reversa: una sola transacción (la del script; sin `psql -1`). Con `psql` sobre datos con 3 pagos repetidos aborta y el volcado queda idéntico, con y sin `ON_ERROR_STOP`; sin repetidos vuelve a V24; `V25MigrationTest` 2/0. El comprobante de una cuenta anulada no indica «ANULADO», igual que en `main`: issue #18, fuera de este cambio.
- L9 (2026-12-28) Textual: "Validé en pantalla los medios repetidos en el 4203: PASSED. Agrega este ajuste al PR #19, junto con el aviso de duplicados". S11-S14 citan el ajuste; "Crea además un issue, sin implementarlo" (issue #20); "Repite unitarias, build y Playwright de cobros. Commit y push a la misma rama. Sin merge. Actualiza el 4203 y avísame."
- L10 (2026-12-28) Interpretación de S13: ante un rechazo del servidor (referencia repetida) se marca la línea y se lleva a ella; mientras el cajero escribe, la línea incompleta se marca y el mensaje ofrece «Ir a la línea», sin saltar solo. S11: la fila única de Total/Abonado/Saldo aplica con alto <= 600 px o ancho >= 768 px; en un teléfono alto se mantiene como estaba.
- L11 (2026-12-28) RED: 4 unitarias, 5 de integración y los e2e de ventana. Final: `verify` 918/0; `ng test` 903/0; build OK (`pay-sheet.scss` 6,06 kB, aviso de presupuesto); Playwright de cobros 116/0. A 1272 x 541 con 4 líneas el área de edición mide 336 px (antes unos 70). Las capturas mostraron montos partidos en dos renglones; corregido con su prueba. El Playwright completo no se repitió.
