# E7 mínimo: cobro y cierre de cuenta (E7-1 a E7-4)

**Estado (2026-12-06): APROBADA por el dueño (L4); implementación en curso, sin commit ni push.** Las decisiones D-E7-1 a D-E7-13 quedaron resueltas en `## Decisiones aplicadas (L4)`; las secciones anteriores se conservan como historia de la ficha. Objetivo: que una cuenta se pueda cobrar y cerrar, y que la mesa quede libre (hito M1 de `docs/07`). Rama: **pendiente de decisión** (propuesta: `feat/e7-pagos-cierre-minimo` desde `feat/fase-5-cuentas-comandas-cocina`, porque esta fase depende de la Fase 5, que está cerrada pero no integrada en `main`). Estrategia de entrega: `ask-on-risk`. Ejecutores de pruebas: backend `./mvnw.cmd -o test` (integración exige base de pruebas, ver D-E7-11), frontend `npx ng test --watch=false`, e2e `npx playwright test` (API simulada). Número de fase: **no definido en las fuentes** (D-E7-12). Mirror de Engram: pendiente.

## Origen y método

Esta ficha se redactó solo a partir de `docs/07`, `docs/02`, `docs/03`, `docs/04`, `docs/06`, `docs/08`, `docs/20` y del código actual (lectura, sin ejecutar nada). No se probó nada en una aplicación real. Todo lo que no está en esas fuentes aparece como **decisión pendiente** (`D-E7-n`) y no como requisito.

## Specs

Las citas entre comillas son textuales de las fuentes. Lo marcado "(supuesto)" es una propuesta mía, no un requisito.

- **S1** (E7-1, P0) "Cajero ve cuentas por cobrar con total y estado" · "Aviso `account.payment-requested`" (`docs/07`). Criterio mínimo: el cajero lista las cuentas por cobrar con total y estado y abre su detalle.
- **S2** (E7-2, P0) "Cajero registra pago con uno o varios medios *(RP-07)*" · "CA-13; Σ = total; `PAYMENT_MISMATCH`". CA-13: "Cuando el cajero registra pagos que suman el total y confirma, entonces la cuenta queda `CLOSED` y la mesa libre." RN-12: "Un pago puede usar varios medios sobre la misma cuenta (RP-07)."
- **S3** (E7-3, P0) "Protección cobro vs. comanda" · "CA-12; bloqueo de cuenta; `expected_version`". CA-12: "Dado el cajero con la cuenta cargada, cuando otra comanda se agrega antes de cobrar, entonces el cobro falla con `STALE_ACCOUNT`." FA-08: "El cajero cobra con `expected_version`; si la cuenta cambió, `409 STALE_ACCOUNT` y debe revisar; si se cerró, el envío recibe `409 ACCOUNT_NOT_OPEN`."
- **S4** (E7-4, P0) "Pago idempotente y único por cuenta" · "CA-14; `UNIQUE(account_id)`". CA-14: "Cuando se reintenta el mismo pago, entonces no se registra dos veces." `docs/06` §1: "`Idempotency-Key: <uuid>` **obligatoria** en `POST` de comandas y pagos."
- **S5** Contrato base de `docs/06` §5: `POST /accounts/{id}/payment`, rol CASHIER, "Registra pago y cierra cuenta. **`Idempotency-Key` obligatoria**"; `GET /payment-methods`, "todos", "Medios activos". Errores definidos: `409 STALE_ACCOUNT`, `409 ACCOUNT_NOT_OPEN`, `409 PAYMENT_MISMATCH`, `409 UNDELIVERED_ITEMS`, `403 CASH_CLOSED` (los dos últimos, ver D-E7-1 y D-E7-3).
- **S6** Modelo de `docs/03`: `payment` (`account_id` único, `cash_session_id`, `total`, `idempotency_key`, `paid_at`, `cashier_id`; `UNIQUE(account_id)`, `UNIQUE(idempotency_key)`), `payment_line` (`payment_id`, `method_code`, `amount`; "`Σ amount = payment.total = total de la cuenta` (verificado en la transacción)"), `payment_method` (`code`, `name`, `active`, `is_cash`). Orden de bloqueo: "`SELECT … FOR UPDATE` sobre `account` en ambas operaciones, mismo orden; `expected_version` en pago; estado verificado bajo bloqueo".
- **S7** Roles: "Registrar pago y cerrar cuenta" solo CASHIER (`docs/02`); "Regla transversal: la cocina **nunca ve precios ni datos de pago**."
- **S8** (supuesto, deriva de CA-13) Al cerrar, `account.status = CLOSED`, `closed_at` se fija y la `version` sube (el comentario de V9 ya lo prevé: "solicitar cierre, reabrir, cerrar"). La mesa queda libre sin escribir en `dining_table`: la ocupación se calcula con cuentas no `CLOSED` (`AccountTableOccupancy`, índice `uq_account_table_not_closed`).

## Ya existe en el código (lectura, no probado en app real)

- `Account` con `status` (`OPEN`, `PAYMENT_REQUESTED`, `CLOSED`), `closed_at`, `version`; `ck_account_status` y `ck_account_closed_at` (`CLOSED` ⇔ `closed_at` no nulo) ya en V9. **La cuenta no necesita migración.**
- `OPEN → PAYMENT_REQUESTED` y `PAYMENT_REQUESTED → OPEN` (`AccountService.requestClose`/`reopen`); con `PAYMENT_REQUESTED` o `CLOSED` no se agregan comandas ni se cancelan platos (`409 ACCOUNT_NOT_OPEN`).
- Total cobrable sin platos cancelados (`CommandItemRepository.totalsByAccount`), `AccountDetailResponse` con `version` y `total`, `GET /accounts?status=…` con acceso de cajero y administrador, `IdempotencyService`, bloqueo de la fila de la cuenta (`lockById`).
- `CommandSentEvent` y el patrón `AfterCommit` + `StreamHub` para eventos.

## No existe

- Ningún código lleva una cuenta a `CLOSED`. No hay tablas `payment`, `payment_line` ni `payment_method` (migraciones V1 a V9), ni `POST /accounts/{id}/payment`, ni `GET /payment-methods`.
- Frontend: la ruta `/cuentas` es solo de WAITER; el cajero tiene Inicio, Menú y Mesas. No hay pantalla de cobro. El canal en vivo del frontend solo se inicia para el mesero.

## Fuera de alcance (no se agrega)

E7-5 cobro con platos sin entregar (P1), E7-6 comprobante (P1), E7-7 CRUD de medios de pago por el Admin (P1), E8 caja y arqueo, E9 reportes, `table.changed` (E3-4), propinas, descuentos, división de cuenta (`docs/08` DP-07 aclara "No es división de cuenta"), anulación o devolución de pagos y reapertura de una cuenta cerrada: ninguna está en las fuentes y no se inventan. La Fase 4B (descuento de inventario) es independiente y va después.

## Decisiones pendientes (el dueño decide; ninguna se asume)

Cada una indica la fuente de la ambigüedad y una propuesta no vinculante.

- **D-E7-1 Caja abierta.** RN-11: "El pago exige caja abierta (RP-11)…" y el contrato incluye `403 CASH_CLOSED`, pero la caja es E8-1 (P1) y no está en E7 mínimo; `DP-11` está PENDIENTE. *Propuesta:* E7 mínimo **sin** caja (`cash_session_id` nulo y sin `CASH_CLOSED`); E8 la vuelve obligatoria.
- **D-E7-2 Desde qué estado se cobra.** `docs/03` dibuja `PAYMENT_REQUESTED → CLOSED`, pero el error `ACCOUNT_NOT_OPEN` del contrato dice "(ya cerrada)" y CA-12 supone una comanda agregada antes de cobrar, algo que con `PAYMENT_REQUESTED` ya no es posible. *Opciones:* (a) solo `PAYMENT_REQUESTED`; (b) también `OPEN`. *Propuesta:* (a). Con (a), CA-12 se reproduce así: el mesero reabre, agrega una comanda y vuelve a solicitar el cierre mientras el cajero tiene cargada la `version` anterior. Falta fijar qué código devuelve el cobro de una cuenta en `OPEN`.
- **D-E7-3 Platos sin entregar.** El contrato trae `confirm_undelivered` y `UNDELIVERED_ITEMS`, pero eso es E7-5 (P1). *Opciones:* (a) no validar y no incluir el campo; (b) rechazar siempre; (c) traer E7-5 a esta fase. *Propuesta:* (a), con el riesgo anotado: cocina todavía puede avanzar platos de una cuenta ya cobrada (observación abierta de la Fase 5: "E7 deberá bloquear la cuenta primero").
- **D-E7-4 Medios de pago.** E7-7 (CRUD) queda fuera, pero el cobro necesita medios. `docs/03` nombra `CASH`, `NEQUI`, `DAVIPLATA`, `TRANSFER`, `CARD`. *Propuesta:* sembrarlos en la migración y exponer `GET /payment-methods` de solo lectura. DP-07 (varios medios) figura PENDIENTE en `docs/08`, aunque RP-07 y E7-2 ya lo suponen: confirmar "varios medios".
- **D-E7-5 Rol que cobra.** `docs/02` y `docs/06` dicen solo CASHIER. *Propuesta:* ADMIN no cobra. Confirmar.
- **D-E7-6 Comprobante.** El ejemplo de `docs/06` devuelve `receipt.number "R-1041"`, pero el comprobante es E7-6 y `ticket_number` está en disputa (S10 de la Fase 5). *Propuesta:* no devolver `receipt` ahora; responder con `payment_id`, `total`, `lines`, `paid_at`.
- **D-E7-7 Eventos.** E7-1 pide "Aviso `account.payment-requested`" y `docs/06` §7.2 define `account.payment-requested` (CASHIER, ADMIN) y `account.closed` (mesero), pero el canal del frontend solo existe para el mesero. *Opciones:* (a) lista con actualización manual o periódica; (b) emitir los eventos y suscribir al cajero. *Propuesta:* (a) ahora, (b) cuando se decida.
- **D-E7-8 Casos sin definir en las fuentes:** cuenta con total 0 (¿se cierra sin líneas?); línea con monto 0 o negativo; mismo medio repetido en dos líneas; medio inactivo (`docs/06` no define su código de error; no hay ninguno asignado). *Propuesta:* total 0 se cierra con líneas vacías; monto > 0; medios repetidos se rechazan con `400`; medio inactivo `422`.
- **D-E7-9 Ids y formato.** El ejemplo de `docs/06` usa `acc_1041`, `pay_55`, `tbl_4`; la Fase 5 implementó ids numéricos. *Propuesta:* numéricos, como `AccountDetailResponse`.
- **D-E7-10 Pantalla del cajero.** No hay ruta para el cajero (`/cuentas` es de WAITER). Nombre y ubicación (`/cobros`, o ampliar `/cuentas`) sin definir en las fuentes (`docs/05` habla de "Cuentas · Caja"). *Propuesta:* ruta nueva `/cobros` solo para CASHIER.
- **D-E7-11 Entorno de pruebas.** Las pruebas de integración y las de concurrencia (S3, S4) necesitan una base de datos de pruebas. El dueño decidió (2026-12-06) no usar `mongui_test` ni preparar otra base por ahora. Sin ese entorno solo corren pruebas unitarias y de frontend con API simulada, y **la protección de concurrencia quedaría sin probar con base real**. Hay que decidir antes de T3.
- **D-E7-12 Número y rama de la fase.** Las fuentes no numeran esta fase (la 4B está nombrada, E7 no). Rama y nombre: ver encabezado.
- **D-E7-13 Orden de validaciones.** Con una cuenta ya cerrada, ¿gana `ACCOUNT_NOT_OPEN` o la repetición idempotente? *Propuesta:* primero la clave de idempotencia (misma clave y cuerpo devuelve la respuesta original con `Idempotency-Replayed: true`), después estado y versión bajo bloqueo.

## Decisiones aplicadas (L4, 2026-12-06)

El dueño pidió no abrir otra ronda de análisis. Resolución de las pendientes:

| Decisión | Resolución |
|---|---|
| D-E7-1 caja | Se cobra **sin caja abierta**; E8 la hará obligatoria. Sin `cash_session_id` ni `CASH_CLOSED` en esta fase. |
| D-E7-2 estado | Solo se cobra desde `PAYMENT_REQUESTED` (`docs/03`). Una cuenta `CLOSED`: `409 ACCOUNT_NOT_OPEN` ("ya cerrada", contrato). Una cuenta `OPEN`: `409 CLOSE_NOT_REQUESTED` (código nuevo y aditivo: `ACCOUNT_NOT_OPEN` sobre una cuenta abierta sería engañoso). |
| D-E7-3 platos sin entregar | **Se impide el cobro** mientras la cuenta tenga platos en `PENDING`, `IN_PREPARATION` o `READY` (los `DELIVERED` y `CANCELLED` no bloquean): `409 UNDELIVERED_ITEMS`. **Sin** `confirm_undelivered` ni confirmación: la confirmación y el resto de E7-5 siguen fuera. Cambio mínimo de alcance: una consulta y un error, sin lógica nueva de estados. No hace falta bloquear los platos: con la cuenta bloqueada y sin comandas nuevas, un plato `DELIVERED` o `CANCELLED` no vuelve a un estado vivo. |
| D-E7-4 medios | Semilla en V10 (`CASH` efectivo, `NEQUI`, `DAVIPLATA`, `TRANSFER`, `CARD`) y `GET /payment-methods` de solo lectura. Varios medios por pago (RP-07). Sin CRUD (E7-7). |
| D-E7-5 rol | Solo CASHIER cobra (ADMIN no). |
| D-E7-6 comprobante | Sin `receipt`. La respuesta trae `paymentId`, `total`, `lines`, `paidAt` (E7-6 queda fuera). |
| D-E7-7 eventos | Sin eventos en vivo nuevos. El cajero lista con "Actualizar" y refresco periódico. |
| D-E7-8 casos | Total 0: se cierra con `lines` vacío. Montos enteros ≥ 1. Medio repetido en dos líneas: `400`. Medio inexistente o inactivo: `422 PAYMENT_METHOD_INVALID`. |
| D-E7-9 ids y formato | Ids numéricos y JSON en camelCase, como el resto de la API implementada (`productId`, `ticketNumber`); por eso `expectedVersion`, `paymentId`, `paidAt`. |
| D-E7-10 pantalla | Ruta `/cobros` solo para CASHIER, etiqueta "Cobros". |
| D-E7-11 entorno | Sin base de pruebas. Solo pruebas unitarias del dominio y del servicio con dobles, y de frontend con API simulada. **La concurrencia con base real NO queda validada** y no se declara validada. |
| D-E7-12 fase | Sin número de fase; la ficha es `e7-pagos-y-cierre-minimo`. Rama: se trabaja en `feat/fase-5-cuentas-comandas-cocina` sin commit; la rama definitiva se decide al revisar. |
| D-E7-13 orden | Primero la clave de idempotencia (réplica), después, bajo bloqueo de la cuenta: estado, `version`, platos sin entregar, medios y suma. |

## Contrato implementado (reemplaza al borrador)

`POST /api/v1/accounts/{id}/payment` · CASHIER · cabecera `Idempotency-Key` obligatoria (como las comandas).

```json
{ "expectedVersion": 4,
  "lines": [ { "method": "CASH", "amount": 20000 }, { "method": "NEQUI", "amount": 25000 } ] }
```

→ `201` (réplica con la misma clave y cuerpo: `200` con `Idempotency-Replayed: true`, como las comandas)
```json
{ "paymentId": 55, "account": { "id": 1041, "status": "CLOSED" }, "table": { "id": 4, "status": "FREE" },
  "total": 45000, "lines": [ { "method": "CASH", "amount": 20000 }, { "method": "NEQUI", "amount": 25000 } ],
  "paidAt": "2026-12-06T15:00:00Z" }
```

Orden de validación, con la fila de la cuenta bloqueada: 1) estado; 2) `version`; 3) platos sin entregar; 4) líneas (repetidos, medios válidos); 5) Σ = total.

| Caso | Respuesta |
|---|---|
| Cuenta inexistente | `404` |
| Cuenta `CLOSED` | `409 ACCOUNT_NOT_OPEN` |
| Cuenta `OPEN` (sin cierre solicitado) | `409 CLOSE_NOT_REQUESTED` |
| `version` distinta de `expectedVersion` | `409 STALE_ACCOUNT` (recargar detalle) |
| Platos `PENDING`, `IN_PREPARATION` o `READY` | `409 UNDELIVERED_ITEMS` |
| Medio repetido en las líneas | `400` |
| Medio inexistente o inactivo | `422 PAYMENT_METHOD_INVALID` |
| Σ líneas ≠ total de la cuenta | `409 PAYMENT_MISMATCH` |
| Falta `Idempotency-Key` o es inválida | `400` |
| Misma clave y distinto cuerpo | `422 IDEMPOTENCY_KEY_REUSED` |
| Rol distinto de CASHIER | `403` |

`GET /api/v1/payment-methods` → `200`, medios activos ordenados: `[{ "code", "name", "isCash" }]`, solo para CASHIER y ADMIN (no hay otro consumidor en esta fase).

Efectos atómicos en una sola transacción, con la fila de la cuenta bloqueada (`FOR UPDATE`, mismo orden que el envío de comandas): validar clave, estado y `version`; Σ = total; insertar `payment` y `payment_line`; `account.status = CLOSED`, `closed_at`, `version + 1`. `UNIQUE(account_id)` es la defensa final.

## Tasks

Ninguna tarea comienza hasta que el dueño apruebe la ficha y resuelva, como mínimo, D-E7-1, D-E7-2, D-E7-3, D-E7-5 y D-E7-11. Rutas de ejecución por decidir al aprobar.

- [x] **T1** (S1, S7) Lectura de contratos y roles: confirmar qué ve el cajero en `GET /accounts` y `GET /accounts/{id}` (roles, `total`, `version`), y fijar D-E7-2, D-E7-9, D-E7-10. Sin código si no hay brecha.
- [~] **T2** (S5, S6) Migración **V10 aditiva**: `payment_method` (sembrada), `payment`, `payment_line`, restricciones del modelo. Sin tocar tablas existentes. `Risk: item 1` (registros financieros nuevos; aditiva, sin cambiar datos existentes).
- [~] **T3** (S2, S3, S4, S8) Servicio de cobro y `POST /accounts/{id}/payment`: bloqueo, validaciones, idempotencia, cierre atómico. `Risk: items 2 y 4` (rol y concurrencia). Pruebas unitarias del dominio (transición a `CLOSED`, Σ = total) y de integración (D-E7-11).
- [x] **T4** (S5) `GET /payment-methods` de solo lectura.
- [x] **T5** (S1, S2, S3) Frontend del cajero: lista de cuentas por cobrar, detalle, formulario de pago con uno o varios medios, manejo de `STALE_ACCOUNT` (recargar), `PAYMENT_MISMATCH` y doble toque (clave de idempotencia por intento), resultado con mesa libre. Pruebas unitarias y e2e con API simulada, en 360, 390, 768 y 1280.
- [ ] **T6** (S3, S4) Pruebas de concurrencia contra base real: cobro frente a comanda (H1, E0-3), doble cobro (CA-14). **Bloqueada por D-E7-11.**
- [~] **T7** Documentación: conciliar `docs/06` §5 con lo implementado y registrar el estado en `docs/07`. Cierre con aprobación del dueño.

## Risk

`Risk: items 2 y 4` en T3 (permisos de cobro y orden de bloqueos); `item 1` en T2 (datos financieros nuevos, aditivos). El verificador independiente corre una vez al final de la fase sobre el diff completo; T3 va en su propio commit para poder revisarse sola.

## Criterios de aceptación

Trazados a CA-12, CA-13 y CA-14 y a los casos de la tabla del contrato:

1. Pago que suma el total: `201`, cuenta `CLOSED`, mesa libre en `GET /tables` (CA-13).
2. Σ distinta: `409 PAYMENT_MISMATCH`, nada se guarda.
3. Cuenta modificada entre la carga y el cobro: `409 STALE_ACCOUNT`, nada se guarda (CA-12).
4. Mismo pago repetido con la misma clave: misma respuesta, un solo `payment` (CA-14); dos intentos concurrentes con claves distintas: uno cobra y el otro recibe un error de estado, no hay dos pagos.
5. Cuenta ya cerrada: sin comandas ni cancelaciones (ya existente), nuevo cobro rechazado.
6. Solo CASHIER cobra; cocina no ve precios ni pagos.

**Cobertura real:** hasta que exista una base de datos de pruebas (D-E7-11) los criterios 3 y 4 solo se podrán verificar con pruebas unitarias o dobles, y no se declararán verificados.

## Dependencias

- Fase 5 (cuentas, comandas, cocina, alerta): cerrada por aprobación del propietario el 2026-12-06; M2 y los pendientes aceptados no se modifican aquí.
- `IdempotencyService`, `lockById` y `AccountTableOccupancy` existentes.
- E8 (caja) y E9 (reportes) dependen de esta fase.
- La Fase 4B no depende de E7 ni al revés; el punto compartido es la cancelación, que E7 ya bloquea con la cuenta no abierta.

## Entrega

Previsión de líneas autoras: backend ~500, frontend ~600, pruebas ~700, documentación ~150 (más de 400). Con `ask-on-risk`, al publicar se pregunta una vez por la estrategia de cadena (`stacked-to-main` o `feature-branch-chain`). Sin commit ni push hasta que el dueño lo pida.

## Log

- L1 (2026-12-06) Petición del dueño, textual: "Sí, redacta la ficha de E7 mínimo (E7-1 a E7-4) en `odd/tasks/`. Alcance autorizado: Crear únicamente la ficha documental. Basarte en `docs/07`, `docs/20`, `docs/02` y el código actual. Definir alcance, dependencias, criterios de aceptación, contrato API y pruebas previstas. Mantener E7 mínimo, sin agregar funcionalidades fuera del P0. Identificar claramente decisiones pendientes y aspectos que no estén definidos en las fuentes."
- L2 (2026-12-06) Restricciones del dueño: sin implementar código, sin modificar otros documentos salvo que sea estrictamente necesario (en ese caso informar antes), sin pruebas que requieran entorno, sin tocar bases de datos ni backend, sin commit ni push. Decisión previa (2026-12-06): no usar `mongui_test`, no modificar `mongui` ni el backend de desarrollo, no preparar otra base de datos por ahora.
- L3 (2026-12-06) Redacción de la ficha por lectura de código y documentos. Hallazgos que condicionan el diseño: (1) nada lleva una cuenta a `CLOSED` y no existen tablas ni endpoints de pago; (2) `account` ya tiene `closed_at`, el CHECK de estado y el de `closed_at`, así que no necesita migración; (3) la mesa se libera al cerrar la cuenta porque la ocupación se calcula con cuentas no `CLOSED`; (4) CA-12 no es reproducible si solo se cobra desde `PAYMENT_REQUESTED`, salvo con reabrir y volver a solicitar el cierre (D-E7-2); (5) el contrato exige `CASH_CLOSED` y `UNDELIVERED_ITEMS`, que dependen de E8 y E7-5, fuera de E7 mínimo (D-E7-1, D-E7-3); (6) las pruebas de concurrencia necesitan base de datos y el dueño decidió no preparar una (D-E7-11). Estado: borrador pendiente de revisión; sin cambios en otros documentos.
- L4 (2026-12-06) Aprobación y decisiones del dueño, textual en lo esencial: "Aprobamos avanzar con E7 mínimo. No quiero otra ronda de análisis ni 13 decisiones bloqueando la implementación." Decisiones: (1) "E7 permite cobrar sin caja abierta. E8 hará obligatoria la caja."; (2) "Solo se cobra desde PAYMENT_REQUESTED, conforme a docs/03."; (3) "El cobro corresponde únicamente al rol CASHIER."; (4) "No preparar otra base de datos ni tocar mongui."; (5) "Implementar las pruebas unitarias y frontend con API simulada disponibles. No afirmar que la concurrencia real está validada si no se ejecuta una prueba contra una base real." Sobre platos sin entregar: "determina si podemos impedir el cobro cuando una cuenta tiene comandas pendientes de entrega, sin ampliar significativamente E7"; resuelto en D-E7-3 (se impide con `UNDELIVERED_ITEMS`, sin confirmación). Resto: "el criterio más simple compatible con los documentos y el código." Restricciones: no reabrir fases cerradas, no agregar funcionalidades fuera del alcance, no preparar entornos nuevos, sin commit ni push hasta la revisión del dueño. Prioridad: "completar el flujo de cobro, cierre de cuenta y liberación de mesa."
- L5 (2026-12-06) Implementación de E7 mínimo, sin commit ni push. **Backend** (inline): migración V10 (`payment_method` sembrada, `payment`, `payment_line`), paquete `payments` (dominio, repositorios, `PaymentService`, `PaymentController`, `PaymentMethodController`), `Account.close(now)`, comentario de `AccountController` actualizado. **Frontend** (un escritor delegado, superficie disjunta): `/cobros` solo CASHIER, lista, detalle, formulario multimedio, errores, resultado; ruta, nav y fixtures. **Pruebas observadas:** backend `./mvnw.cmd -o test -Dtest=AccountTest,PaymentServiceTest` 23 pruebas, 0 fallos (rojo observado antes por compilación); frontend Vitest 35 archivos, 330 pruebas, 0 fallos; `ng build` OK (aviso de presupuesto de `shell.scss` preexistente); Playwright completo según el escritor: 344 pasadas, 8 omitidas, 0 fallos (no repetido por mí). **NO validado, por decisión del dueño de no usar base de datos:** la migración V10 y el mapeo JPA contra PostgreSQL real (`ddl-auto: validate`), el bloqueo de la fila de la cuenta, `UNIQUE(account_id)`, la idempotencia contra `idempotency_key`, el contrato completo HTTP y la seguridad por rol de los endpoints, y la concurrencia cobro frente a comanda. T2 y T3 quedan `[~]`; T6 (concurrencia con base real) y T7 (documentación y cierre) siguen abiertas. Sin prueba de integración escrita: no se podría ejecutar. Platos sin entregar: se impide el cobro (D-E7-3). Riesgo anotado: no se bloquean los platos al cobrar; se argumenta que no hace falta (cuenta bloqueada, sin comandas nuevas), pero no está probado con base real.
- L6 (2026-12-06) Cierre de E7 para revisión del dueño, sin commit ni push. `docs/06` §5 y la nota de §3 conciliados con lo implementado (único documento tocado fuera de la ficha, exigido por T7); `docs/07` y `docs/02` sin cambios. Playwright completo repetido por el agente principal: 344 pasadas, 8 omitidas, 0 fallos (4 tamaños). T7 queda `[~]`: falta registrar el estado en `docs/07` y el cierre, que dependen de la revisión del dueño y de la validación con base real. Pendientes de validación real: V10 y mapeo JPA, bloqueo y `UNIQUE(account_id)`, idempotencia, seguridad por rol y concurrencia cobro frente a comanda (T6). Sin verificador independiente todavía (items 2 y 4): corresponde antes de cerrar la fase.
