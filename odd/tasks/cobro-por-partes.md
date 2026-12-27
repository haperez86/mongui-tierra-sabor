# Cobro por partes (abonos) con saldo pendiente

**Estado (2026-12-27): implementado y verificado; sin commit. Pendientes: preguntas de L7.** Rama `feat/cobro-por-partes` (desde `main`, `74ce3a2`). Entrega: `ask-on-risk`; sin commit, push, PR ni merge sin autorización (un merge a `main` despliega). Runners: `./mvnw verify` (con `DB_TEST_URL` a una base de pruebas), `npx ng test --watch=false`, `npm run build`, `npx playwright test`.

## Specs

Citas textuales del dueño.

- **S1** "El cajero registra uno o más abonos por valor sobre una cuenta con cierre solicitado."
- **S2** "Saldo = total de la cuenta − abonos activos. Lo calcula el backend; el frontend solo lo muestra."
- **S3** "Un abono es mayor que 0 y no supera el saldo."
- **S4** "Cada abono tiene sus medios, referencias, efectivo recibido y cambio. Dos abonos de la misma cuenta pueden usar el mismo medio."
- **S5** "Con saldo mayor que 0, la cuenta sigue abierta y la mesa ocupada. Con saldo 0, se cierra y libera la mesa."
- **S6** "Cada abono entra a la caja abierta en ese momento. Solo su parte en efectivo suma al cajón."
- **S7** "Se pueden agregar platos después de un abono: sube el total y el saldo."
- **S8** "No se puede quitar un producto si el total queda por debajo de lo abonado."
- **S9** "No se puede liberar la mesa con abonos activos: primero se anulan."
- **S10** "Solo el administrador anula un abono, con motivo y auditoría, y solo si su caja sigue abierta. Al anularlo, el saldo sube."
- **S11** "Cobrar todo de una vez debe seguir funcionando igual y con los mismos toques."
- **S12** Pantalla de cobro: "Total, Abonado y Saldo siempre visibles, y la lista de abonos con hora, medio, referencia y valor." Acciones: "«Cobrar todo» (principal) y «Abonar una parte»." "En la lista de cuentas, mostrar el saldo cuando haya abonos."
- **S13** "Comprobante por abono con el saldo restante, y uno final con todos."
- **S14** "Responsive en escritorio y a 390 px, con el diseño actual."
- **S15** "Informes: lo recaudado suma abonos activos; «cuentas cobradas» cuenta solo cuentas cerradas."

- **S16** (D0-D5, textual) "quita UNIQUE(account_id) sin tocar datos y agrega el disparador. Además, bloquea la fila de la cuenta (o un mecanismo equivalente) al abonar." · "el administrador cierra con «saldo no cobrado», con motivo y auditoría, solo si hay abonos activos. Libera la mesa. En informes va separado: no es recaudo ni efectivo." · "el cajero confirma con «Cerrar cuenta»." · "los platos sin entregar no impiden abonar una parte. Solo impiden el cierre, sea con «Cobrar todo» o con el abono que deja el saldo en 0." · "no se anula un abono suelto de una cuenta cerrada. «Anular cuenta cobrada» anula todos sus abonos en una sola transacción, y solo si todas sus cajas siguen abiertas. Si alguna está cerrada, no anula ninguno." · "Ticket promedio = lo cobrado de las cuentas cerradas en el periodo / número de esas cuentas. No uses el recaudo del periodo." · "El administrador también puede imprimir el comprobante final."
- **S17** Abono duplicado: "Rechazar en backend la misma referencia y medio electrónico entre abonos activos de una misma cuenta." "Si ya hay un abono activo con el mismo medio y valor, pedir confirmación mostrando hora y valor del anterior." "Tras un error de red, recargar la cuenta antes de permitir otro intento."
- **S18** "Interruptor de configuración para habilitar los abonos. Apagado: no se crean abonos parciales, «Cobrar todo» funciona igual y las cuentas con abonos existentes se pueden terminar de pagar, anular o cerrar."
- **S19** "Cierre de caja con cuentas que tienen saldo: avisar con mesa y saldo, sin bloquear. El saldo se puede cobrar en el turno siguiente."

- **S20** (L5, saldo no cobrado) "Monto = entregado − abonos activos. Los platos sin entregar se cancelan y su inventario vuelve, igual que al liberar una mesa." · "Si da 0: no hay pérdida. La cuenta se cierra como pagada, no como CANCELLED." · "Si es negativo (se pagó comida que no salió): rechazar, mostrar la diferencia y no cambiar nada."
- **S21** (L5, frontend) "Interruptor apagado: la pantalla de cobro queda exactamente igual que hoy." · "El monto del abono empieza vacío, no con el saldo completo, y acepta 80500, 80.500 y $ 80.500." · "Al dividir un abono entre medios, la línea automática se calcula sobre el monto del abono, no sobre el total." · "Tras abonar: mostrar saldo restante y cambio, y quedarse en la cuenta para el siguiente abono." · "Diálogo de posible duplicado con hora, medio y valor del anterior." · "Tras un error de red, recargar la cuenta antes de otro intento. Incluye el issue #15." · "Anular abono: solo administrador, con motivo." · "Aviso al cerrar caja, CSV, dashboard y comprobantes." · "Escritorio y 390 px."

## Diagnóstico (código actual, solo lectura)

### Cuenta, pago, líneas y caja
- `payment`: **un pago por cuenta**, `CONSTRAINT uq_payment_account UNIQUE (account_id)` (`V10__payments.sql:31`); además `idempotency_key` único global, `total >= 0`, `status ACTIVE|VOIDED` (V22), `cash_session_id` (V11).
- `payment_line`: medio único **por pago** (`uq_payment_line_method`), `amount > 0`, `reference` (V13), `cash_received_amount >= amount` (V14). No impide repetir medio entre pagos distintos.
- `PaymentService.pay` (`PaymentService.java:116-162`): bloquea cuenta y luego caja; exige `PAYMENT_REQUESTED`, caja abierta de la jornada, `version`, platos entregados y Σ = total (409 `PAYMENT_MISMATCH`); cierra la cuenta e inserta el pago con `paid_at = closed_at` (línea 154).
- Cuenta: la mesa se ocupa con cuentas `OPEN` o `PAYMENT_REQUESTED` (índice único parcial, V22). No hay total guardado: se suma de `command_item` no cancelados.

### Qué asume «cuenta cobrada = un pago»
| Área | Dónde | Efecto con varios abonos |
|---|---|---|
| Informes: cuentas cobradas y recaudado | `JdbcReportQueries.java:23-28` | `count(*)` de pagos cuenta abonos, no cuentas |
| Informes: productos más vendidos | `JdbcReportQueries.java:48-58` | **El `join payment` multiplica unidades y valor por el número de abonos** |
| Informes: medios | `JdbcReportQueries.java:31-45` | Correcto (suma líneas); "Pagos" cuenta abonos |
| CSV de ventas | `report-export.service.ts:40-70` | Hereda las cifras del informe |
| Dashboard «por cobrar» | `dashboard.model.ts:18` | Suma totales; debe sumar saldos |
| Caja, arqueo, historial de caja | `CashSessionRepository.java:33-80` | Correcto: suma líneas por turno |
| Mi actividad del cajero | `JdbcCashierActivityQueries.java:27-68` | Cuenta abonos como cobros; "Imprimir" pide el comprobante por cuenta |
| Comprobante | `PaymentReceiptService.java:73` | `findByAccountId` devuelve `Optional`: **falla con dos filas** |
| Anular cuenta cobrada | `CorrectionService.java:143-151` | Igual; y solo revisa una caja |
| Lista de cobradas en Correcciones | `CorrectionQueries.java:130-145` | Repite la cuenta por cada abono |
| Quitar producto (admin) | `ItemCancellationService.java:112-131` | No conoce lo abonado |
| Cancelar plato (mesero/admin) | `ItemCancellationService.java:65-91` | Igual |
| Liberar mesa | `TableReleaseService.java:73-123` | No conoce abonos |
| Reinicio de datos | `V23` | Correcto: borra `payment` completo |
| Inventario | `SaleStockService` (se descuenta al enviar comanda) | No depende del pago |

### Cerrar caja con cuentas abiertas (hoy)
`CashService.close` (`CashService.java:212-226`) solo exige arqueo vigente; **no mira cuentas abiertas**. Propuesta: seguir permitiendo el cierre, con aviso que liste las cuentas con abonos y saldo. Ver D1.

### Agregar platos con cierre solicitado
**No se puede**: `CommandService.java:100` exige `OPEN`. El mesero responsable reabre (`AccountService.java:128-136`), agrega y vuelve a solicitar el cierre. S7 se cumple así: los abonos se conservan al reabrir; mientras está `OPEN` no se puede abonar (S1) y la cuenta no aparece en «Por cobrar».

## Modelo

**Un abono es un `payment`** (su `total` es el valor del abono), con sus `payment_line`. Saldo = Σ `subtotal` de platos no cancelados − Σ `payment.total` con `status = 'ACTIVE'`.

- Todo abono: bloqueo de la cuenta (`FOR UPDATE`) → caja → validaciones → insertar → **subir `account.version`** → si saldo 0, `close()`.
- **Concurrencia:** el segundo cajero espera el bloqueo y recibe `STALE_ACCOUNT` (la versión subió); el saldo se revalida bajo el mismo bloqueo; el disparador de V24 es la última defensa.
- **Idempotencia:** se reutiliza `IdempotencyService` (misma clave y cuerpo: réplica; otro cuerpo: 422). Se incluye el issue #15: renovar la clave al cambiar «Efectivo recibido». Es seguro **porque** la versión sube con cada abono: si el primer intento se registró, el reintento da `STALE_ACCOUNT`, recarga y muestra el abono. Tras un fallo de red, la pantalla recarga el resumen antes de dejar reintentar.
- Riesgo residual: cerrar la ventana y volver a abrirla crea clave y versión nuevas. La lista de abonos (hora y valor) es la protección para que el cajero no repita.

## Migración (`V24__partial_payments.sql`)

1. `ALTER TABLE payment DROP CONSTRAINT uq_payment_account;` + `CREATE INDEX ix_payment_account ON payment (account_id);` — **no es estrictamente aditiva** (D0).
2. `ALTER TABLE payment ADD COLUMN balance_after bigint;` (nulo en históricos): para reimprimir el comprobante con el saldo de ese momento.
3. Disparador `BEFORE INSERT ON payment`: rechaza si Σ activos + `NEW.total` > total de la cuenta. Protege también a la versión anterior.
4. Ensanchar `ck_correction_audit_kind` con `PARTIAL_PAYMENT_VOIDED` (recrear el CHECK, como hizo V22).

No modifica filas existentes. `deploy/rollback/V24__partial_payments_rollback.sql`: se niega si alguna cuenta tiene más de un pago.

## API

`POST /payment` sin abonos se comporta exactamente como hoy (S11). Los cambios de respuesta solo agregan campos.

| Método y ruta | Rol | Comportamiento |
|---|---|---|
| `POST /accounts/{id}/payment` | CASHIER | «Cobrar todo»: Σ líneas = **saldo** (= total si no hay abonos); cierra. 409 `PAYMENT_MISMATCH` |
| `POST /accounts/{id}/payments` | CASHIER | Abono: `{expectedVersion, lines}`, 0 < Σ ≤ saldo; `Idempotency-Key` obligatoria. 409 `PAYMENT_EXCEEDS_BALANCE` |
| `GET /accounts/{id}/payments` | CASHIER, ADMIN | `{total, paid, balance, version, payments:[{id, at, cashier, amount, balanceAfter, status, lines}]}` |
| `GET /accounts/{id}/payments/{paymentId}` | CASHIER | Comprobante de un abono |
| `GET /accounts/{id}/payment` | CASHIER | Comprobante final con todos los abonos (una cuenta de un solo pago responde como hoy) |
| `GET /accounts`, `GET /accounts/{id}` | igual | Agregan `paid` y `balance` (cocina no ve precios ni pagos) |
| `POST /corrections/payments/{id}/void` | ADMIN | `{expectedVersion, reason}`; cuenta viva y caja del abono abierta. 409 `CASH_SESSION_CLOSED`, `ACCOUNT_NOT_OPEN` |

Errores nuevos: `BELOW_PAID_AMOUNT` (quitar o cancelar plato, S8) y `ACCOUNT_HAS_PAYMENTS` (liberar mesa, S9).

Informes (S15): recaudado = Σ pagos activos por `paid_at`; «cuentas cobradas» = cuentas `CLOSED` por `closed_at`; ticket promedio = total de esas cuentas ÷ su número; productos = de cuentas `CLOSED` por `closed_at` (sin multiplicar). En los datos existentes `closed_at = paid_at`, así que las cifras no cambian. «Anular cuenta cobrada» anula **todos** sus abonos y exige todas sus cajas abiertas.

## Pantallas

- **Cobrar:** encabezado fijo con Total, Abonado y Saldo; lista de abonos (hora, medio, referencia, valor, imprimir). «Cobrar todo $ saldo» principal, con los mismos toques que hoy; «Abonar una parte» secundaria: pide el valor y reparte en medios como el pago dividido actual (misma línea automática, contra el valor del abono).
- **Por cobrar:** «Saldo $ X» cuando haya abonos.
- **Mi actividad:** cada abono es un cobro; "Imprimir" abre el comprobante del abono.
- **Correcciones:** «Anular abono» con motivo; la lista de cobradas muestra una fila por cuenta.
- **Caja (cierre):** aviso de cuentas con saldo (según D1).
- Escritorio y 390 px, mismos componentes.

## Decisiones anteriores que este cambio contradice

| Ficha | Decisión | Cambio |
|---|---|---|
| e7, S4 y S6 | `UNIQUE(account_id)`, "único por cuenta" | Varios pagos por cuenta |
| e7, S2 y S6 | "Σ = total"; `payment.total` = total de la cuenta | `payment.total` = valor del abono |
| e7, D-E7-6 y «Fuera de alcance» | Sin división de cuenta, sin anulación de pagos | Abonos y anulación |
| cobros-rediseno, S3 | "El cálculo del cambio y el registro del pago siguen funcionando igual" | Se agrega el abono; el cobro total no cambia |
| correcciones, S3 | Quitar producto "recalculando el total" | Puede rechazarse (S8) |
| correcciones, S4 | "cuenta y pago pasan a VOIDED" (singular) | Se anulan todos los pagos |
| V11 (comentario) | Sin "confirmación de cuentas abiertas" al cerrar caja | Aviso de cuentas con saldo |

Se mantiene (fase 5): con cierre solicitado no se agregan comandas.

## Decisiones aplicadas (L3)

D0 a D5 resueltas en S16; reemplazan las propuestas anteriores. Verificado para D3: solicitar el cierre **no** exige platos entregados (`AccountService.java:113-121`; el botón del mesero tampoco), así que no hay bloqueo.

## Tasks

Cada paso escribe primero sus pruebas en rojo. Ninguno empieza sin aprobación y sin D0 a D5.

- [x] **T1** (S1-S6, S11) V24, disparador, reversa y `PaymentService`: abono, cobro del saldo, idempotencia, concurrencia. `Risk: items 1, 4`.
- [x] **T2** (S7-S9) Reglas en cancelar, quitar y liberar. `Risk: item 4`.
- [x] **T3** (S10) Anular abono, anular cuenta con varios pagos, auditoría, D1 y D2. `Risk: items 1, 2`.
- [x] **T4** (S15, S19; inline; sin commit) Informes, CSV, dashboard, caja (aviso) y Mi actividad.
- [x] **T5** (S2, S12, S14, S21; inline; sin commit) Pantalla de cobro, lista, correcciones y clave de idempotencia (#15).
- [x] **T6** (S13; inline; sin commit) Comprobantes.
- [x] **T7** (inline + verificador independiente; sin commit) `docs/06` y `docs/28`, verificación completa e independiente.

## Pruebas

Cuenta de $640.000. B = integración contra PostgreSQL, F = frontend.

| # | Caso | Nivel |
|---|---|---|
| 1 | "Abono Nequi 100.000 → saldo 540.000, mesa ocupada." | B, F |
| 2 | "Segundo abono Nequi 200.000 con otra referencia → saldo 340.000." | B, F |
| 3 | "Abono efectivo 40.000, recibe 50.000 → cambio 10.000, saldo 300.000." | B, F |
| 4 | "Abono de 300.001 → rechazado en pantalla y en backend." | B, F |
| 5 | "Agregar un plato de 22.000 → total 662.000, saldo 322.000." (reabrir, agregar, entregar, solicitar cierre) | B |
| 6 | "Quitar un producto que deje el total por debajo de lo abonado → rechazado." (cancelar y quitar) | B |
| 7 | "Liberar la mesa con abonos → rechazado." (también forzado) | B |
| 8 | "Anular el abono de 200.000 → saldo 522.000, con auditoría. Un cajero no puede hacerlo." | B, F |
| 9 | "Pagar el saldo → cuenta cerrada y mesa libre." | B, F |
| 10 | "Caja: con el abono del caso 3, el efectivo esperado sube solo 40.000." | B |
| 11 | "Dos abonos simultáneos que juntos superan el saldo → solo entra uno." | B |
| 12 | "Reintento con la misma clave → un solo abono." | B, F |
| 13 | "Cobro completo de una vez → igual que hoy." | B, F, e2e |
| 14 | "Migración sobre datos existentes → mismos totales por turno e informes." | B (V23 → V24 con datos) |
| 15 | "Abonar con un plato sin entregar → permitido. Pagar todo el saldo → rechazado." | B |
| 16 | "Dos abonos en turnos distintos → cada caja suma solo el suyo." | B |
| 17 | "Cerrar con saldo no cobrado → mesa libre e informes correctos." | B |
| 18 | "Referencia Nequi repetida en la cuenta → rechazada. Mismo medio y valor con otra referencia → pide confirmación." | B, F |
| 19 | "Anular una cuenta con un abono en caja cerrada → no se anula ninguno." | B |
| 20 | "Producto vendido en una cuenta con 3 abonos → se cuenta una sola vez." | B |
| 21 | "Interruptor apagado → no se puede abonar y el cobro completo funciona." | B |
| 22 | "Revertir el código a la versión actual sobre la base migrada y sin abonos → el cobro completo funciona." | manual contra PostgreSQL |

Además: pruebas existentes, build, e2e a 390 px y escritorio. Las pruebas actuales que insertan pagos a mano pueden chocar con el disparador y habrá que revisarlas.

## Risk

`Risk: items 1 (datos financieros y migración), 2 (quién anula), 3 (contratos que informes y caja consumen), 4 (concurrencia)`. Verificador independiente al final sobre el diff completo.

## Reversa

- El despliegue respalda la base antes de migrar. Si el health falla vuelve el jar anterior; Flyway ignora por defecto las migraciones futuras (`ignoreMigrationPatterns = *:future`, sin cambio en el proyecto).
- Volver atrás **sin abonos registrados**: revertir el PR. Sin efecto en datos.
- Con abonos: antes hay que completar o anular toda cuenta viva con abonos (la versión anterior cobraría el total; el disparador lo impide, con un mensaje confuso, y permitiría liberar la mesa). Con cuentas ya cerradas por abonos, la versión anterior suma bien la caja, pero cuenta abonos como cuentas, multiplica productos en informes y falla al anular o reimprimir esas cuentas. No se borra nada.

## Criterios de aceptación

Los 14 casos en verde; suites existentes y build en verde; una cuenta sin abonos se cobra con los mismos toques y el mismo cuerpo que hoy.

## Entrega

Previsión: backend ~700 líneas, frontend ~800, pruebas ~1.200, migración y documentación ~200 (muy por encima de 400). Commits por unidad (T1 a T6); al publicar se pregunta la estrategia de PR. **Ningún PR parcial puede ir a `main`**: el despliegue es automático y los abonos sin informes corregidos darían cifras falsas. No desplegar en horario de servicio.

## Log

- L1 (2026-12-27) Petición del dueño (reglas, pantallas y pruebas citadas textuales en S1-S15 y «Pruebas»). Contexto textual: "Hoy la cuenta se cobra completa en un solo pago (PaymentService valida suma = total, 409 PAYMENT_MISMATCH). «Dividir el pago» reparte ese cobro entre medios, sin repetir medio." "Problema real: en mesas de grupo cada persona paga lo suyo en momentos distintos y varias usan Nequi. Como no se puede repetir, registraron Nequi como Transferencia." Fase 1: "Crea únicamente odd/tasks/cobro-por-partes.md" y "Detente ahí. No escribas código hasta que yo apruebe el plan, aunque estés en modo automático." Restricciones: sin producción, VPS ni su base; sin commit, push, PR ni merge sin autorización; no modificar otras tareas; no tocar otras apps; sin OpenSpec ni SETI-Spec; "Si una regla choca con el código, detente y pregúntame."
- L2 (2026-12-27) Diagnóstico por lectura de código; no se ejecutó ninguna prueba en esta fase. Los registros históricos de Nequi como Transferencia no se corrigen (fuera de alcance).
- L3 (2026-12-27) Aprobación textual: "Apruebo el plan de odd/tasks/cobro-por-partes.md con estas decisiones. Actualiza primero el archivo y luego sigue con la Fase 2." Decisiones y cambios citados en S16-S19 y en «Pruebas» 15-22. Forma de trabajo: "Sigue los 7 pasos. Al terminar cada uno, ejecuta las pruebas y actualiza la tarea." "Detente al terminar el backend (modelo, API, caja, informes y correcciones), antes del frontend, y entrégame el informe."
- L4 (2026-12-27) Backend en el árbol de trabajo, sin commit. `./mvnw verify`: 887 tests, 0 fallos (incluye `PartialPaymentIntegrationTest` 18 y `V24MigrationTest` 3, contra PostgreSQL). Caso 22: jar de `74ce3a2` sobre la base migrada sin abonos: cobro 44.000, comprobante, caja, informe y anulación correctos. Desviaciones: las pruebas nuevas se escribieron después del código (no en rojo primero); «saldo no cobrado» = cuenta `CANCELLED` + columna `account.written_off_amount`; interruptor `APP_PARTIAL_PAYMENTS_ENABLED` apagado por defecto; `POST /accounts/{id}/close-settled` y `GET /cash-sessions/current/open-balances` son endpoints nuevos; verificador independiente pendiente para el final (T7).
- L5 (2026-12-27) Textual: "Sí: el saldo no cobrado cuenta solo lo entregado. Antes del frontend, resuelve y prueba lo siguiente." A a F (saldo no cobrado, total del disparador, solicitar cierre con platos sin entregar, cuentas con saldo no cobrado, validez de las pruebas, reversa de V24); "Las demás desviaciones quedan aprobadas. El interruptor sigue apagado por defecto. Si A–F pasan sin cambiar el plan, continúa con el frontend"; "Después: pruebas de frontend, e2e, build, backend completo y la verificación independiente de T7. Déjalo corriendo en localhost:4202 con el interruptor encendido y detente." Citas de S20 y S21. "sin producción ni VPS, sin commit, push, PR ni merge, sin inventar resultados."
- L6 (2026-12-27) A a F en verde. La prueba de concurrencia original no detectaba la falta del bloqueo de cuenta (la tapaba el bloqueo de caja); se agregó una que falla 5/5 sin él. Frontend inline. `npx ng test`: 884 en verde; `npm run build` en verde (avisos de presupuesto de estilos); `npx playwright test`: 849 en verde, 5 fallos (4 por el mock del comprobante por abono, corregido; 1 en costing no repetido), y en la repetición de las specs afectadas 280 en verde; `./mvnw -o verify`: BUILD SUCCESS. Las pruebas de frontend se escribieron después del código.
- L7 (2026-12-27) Verificación independiente: «no listo» (comprobante de abono en blanco al imprimir, comprobante de cuenta anulada con abonos anulados, diálogo de duplicado vigente tras editar, reversa sin proteger cuenta viva con un abono, comprobante final inaccesible). Corregidos; en el recheck F1-F5 resueltos y F7 en su mayoría. Final: `./mvnw -o verify` 898/0; `ng test` 885/0; build en verde; e2e 853 en verde, 10 omitidos, 1 fallo en `costing.spec.ts:55` phone-390 (45/45 al repetirlo aislado). Preguntas abiertas: otro cajero no puede reimprimir un abono ajeno; los abonos de una cuenta con saldo no cobrado no se pueden anular; «Confirmar cierre» queda habilitado mientras cargan los saldos. App de prueba en `localhost:4203` (backend 8083, base `mongui_demo` en 5439, interruptor encendido): 4202 estaba ocupado por el servidor del dueño.
- L8 (2026-12-27) Textual: "Validé en localhost:4203 el recorrido de $640.000: PASSED. Corrige estos detalles antes del commit:" (1) "Anular abono: la lista no muestra la referencia. [...] Agrégala." (2) "Al pagar el saldo, la pantalla final dice «Total cobrado $ 500.000» en una cuenta de $ 640.000. Mostrar: total de la cuenta, abonos anteriores y este pago. Revisa que el comprobante tenga el mismo criterio." (3) "La lista «Por cobrar» no se actualiza tras un abono [...] Debe refrescarse sola." (4) "Con abonos, el dato principal en la lista y en el pie del detalle debe ser el Saldo; el Total, secundario. En el pie, además, el botón Cobrar quedó sin ocupar todo el ancho." (5) "Auditoría: dice «Payment #2». Mostrar «Abono #2» y revisar que no queden otras entidades en inglés." (6) "Cambiar por «Sin cuentas cerradas hoy»." Respuestas: "sí, cualquier cajero puede reimprimir abonos de otro." "bloqueado mientras cargan los saldos. Si la carga falla, avisar y permitir cerrar." "acepto que sus abonos no se puedan anular en esta versión. El diálogo debe listar los abonos con su referencia y advertir que es definitivo. Crea el issue." Autoriza commit, push de la rama y PR contra main si todo pasa; "No merge ni auto-merge"; "No modifiques las pruebas de costos."
- L9 (2026-12-27) Puntos 1 a 6 y las tres respuestas aplicados. `./mvnw -o verify` 900/0; `ng test` 894/0; build en verde; e2e completo 853 en verde, 10 omitidos, 1 fallo en `costing.spec.ts:55`, intermitente y reproducido en `74ce3a2` sin este cambio (2 de 60); tras un ajuste de estilos, e2e de cobros repetido 124/0. Revisión visual a 390 px, escritorio e impresión. Limitación de saldo no cobrado registrada en https://github.com/haperez86/mongui-tierra-sabor/issues/16.
