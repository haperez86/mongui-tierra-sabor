# Fase 5: cuentas, comandas y cocina (con alerta al mesero)
Objetivo: que el mesero abra la cuenta de una mesa, envíe comandas, cocina las prepare y el mesero responsable reciba el aviso de que un plato está listo y lo marque entregado. Flujo: Mesa → Cuenta → Comanda → Cocina → Plato listo → Alerta al mesero → Plato entregado. **No incluye cobro.** Fuentes: `docs/07` (E4, E5, E6), `docs/02`, `docs/06` §3, §4 y §7, `docs/03` §6, `docs/08` y `docs/20` §10.
Rama propuesta (a crear al empezar, desde `feat/fase-4a-unidades-recetas`): `feat/fase-5-cuentas-comandas-cocina`. Entrega: `ask-on-risk`, sin push. Runner: backend `./mvnw.cmd` contra `mongui_test`; frontend `npx ng test --watch=false` y Playwright.
**Estado: definida y aprobada por el dueño (2026-12-04); sin implementación iniciada.** No se creó la rama ni hay commits de la fase. Mirror de Engram: **pendiente** (no autorizado).

## Specs

Citas textuales del dueño entre comillas; el resto son referencias a las fuentes.

- **S1** Alcance: "E4 Cuentas: E4-1, E4-2 y E4-3. E5 Comandas: E5-1 a E5-7. E6 Alertas: E6-1 a E6-6." "El flujo termina cuando el mesero responsable marca el plato como DELIVERED." "No incluye cobro."
- **S2** E4 (`docs/07`): E4-1 el mesero abre cuenta en mesa libre (CA-02, índice único parcial, `TABLE_OCCUPIED` con el nombre del responsable CA-03, RN-01); E4-2 el mesero consulta y retoma sus cuentas (lista y detalle con `version` y total); E4-3 el mesero solicita cierre y reabre (`OPEN ↔ PAYMENT_REQUESTED`, bloquea comandas, RN-03).
- **S3** E5 (`docs/07`): E5-1 envía comanda con varios platos y observaciones (CA-04, observación ≤140, precio congelado RN-08); E5-2 envío idempotente (CA-05, FA-09); E5-3 agrega más comandas a la cuenta abierta (CA-11); E5-4 cocina ve el tablero sin precios, con tiempos y observación resaltada (CA-15, colores por antigüedad DP-20); E5-5 cocina cambia el estado por plato (CA-06, RN-04, `409 STALE_STATE`); E5-6 el mesero marca `DELIVERED` (CA-10, `NOT_RESPONSIBLE`); E5-7 el mesero cancela un plato `PENDING` (FA-01, FA-02).
- **S4** E6 (`docs/07`): E6-1 al pasar a `READY` se crea una notificación por plato (CA-07, CA-08, RN-05, misma transacción que el cambio de estado); E6-2 canal SSE con `Last-Event-ID`, heartbeat y reconexión con backoff (CA-09, FA-04); E6-3 banner "¡Pedido listo!" con mesa, plato y observación, sonido, vibración si hay y pulso visual (`docs/05` §6); E6-4 pestaña "Listos" derivada del estado, funciona sin SSE; E6-5 estados `CREATED/RECEIVED/ATTENDED` visibles en cocina; E6-6 resumen "comanda completa" (RN-06, solo comandas con ≥2 platos).
- **S5** Criterios transversales que la fase debe cumplir: CA-12 y FA-07 (bloqueo de fila; las adiciones de comandas se serializan, ambas válidas), FA-03 (el carrito se conserva en el dispositivo y el reintento reutiliza la misma `Idempotency-Key`), FA-04 (sin conexión no se envían comandas), FA-06 (`409 TABLE_OCCUPIED` con el nombre del responsable), RN-01, RN-03 a RN-08.
- **S6** Contrato (`docs/06`): `POST /accounts`, `GET /accounts?status=`, `GET /accounts/{id}`, `POST /accounts/{id}/request-close`, `POST /accounts/{id}/reopen`; `POST /accounts/{id}/commands` (`Idempotency-Key` obligatoria; `409 ACCOUNT_NOT_OPEN`, `403 NOT_RESPONSIBLE`, `400 NOTE_TOO_LONG`); `PATCH /items/{id}/status` (solicitud condicional `{from,to}`; `409 STALE_STATE`, `403 TRANSITION_NOT_ALLOWED`); `POST /items/{id}/cancel`; `GET /kitchen/board`; `GET /stream`, `GET /notifications`, `POST /notifications/{id}/received`, `GET /waiter/ready-items`. Eventos SSE: `item.ready`, `command.complete`, `kds.command.created`, `kds.item.cancelled`, `kds.item.updated`.
- **S7** Fuera de la fase: "E5-8 Historial de cocina: fuera de alcance." "E6-7 Escalamiento: fuera de alcance." E7 a E10 fuera de alcance. Por lo tanto no se implementa `GET /kitchen/history` ni los eventos `account.payment-requested` y `account.closed`.
- **S8** E3-4 `table.changed`: "incluir únicamente si es necesario para mantener coherencia con la apertura de cuenta y el canal SSE. No ampliar E3 más allá de este evento." Queda como tarea **condicional** (T9): solo la emisión del evento, sin pantallas ni otra historia de E3, y solo si al implementar T2 y T6 la coherencia entre la apertura de cuenta y el canal SSE lo exige. No es estrictamente necesaria para el flujo (CA-03 se resuelve con `409 TABLE_OCCUPIED`); si no hace falta, no se implementa. Conflicto no resuelto: confirmar con el dueño (ver "Pendientes de reconciliación documental"). Que la lista de mesas muestre "ocupada" no es E3-4: es consecuencia de abrir una cuenta (CA-02) y va en T2.
- **S9** Cierre de cuentas: "Para esta fase acepto la opción (a): las cuentas pueden quedar en PAYMENT_REQUESTED hasta que se implemente E7 Pagos." "No agregues un cierre administrativo nuevo ni implementes pagos." Consecuencia documentada: por RN-01 la mesa de una cuenta no cerrada puede permanecer ocupada hasta la futura fase de pagos.
- **S10** `ticket_number`: "Mantén `ticket_number` como identificador secuencial de la cuenta, según `docs/03` y `docs/06`." La contradicción con `docs/14` §6 ("ticket secuencial (B9)" fuera de alcance de la paridad) queda **pendiente de reconciliación documental**, sin eliminar ni cambiar el campo en esta fase.
- **S11** Inventario: "El descuento automático de inventario ocurre al enviar la comanda." "La implementación corresponde a la futura Fase 4B." "La Fase 5 define el evento de envío, pero no descuenta inventario." "La cancelación y reposición automática de stock también quedan para 4B." "No implementes el suscriptor de inventario ni los movimientos SALE/SALE_REVERSAL." En la Fase 5 la comanda no valida ni descuenta stock y no devuelve `OUT_OF_STOCK`; la marca "Agotado" de la carta (4A) no bloquea el envío.
- **S12** Evento de envío: "un evento interno de envío de comanda dentro de la transacción, con commandId, accountId y los datos de cada plato necesarios para la futura 4B." "No agregues complejidad ni infraestructura de mensajería externa. La publicación debe respetar las transacciones y el orden de bloqueos documentado." Carga mínima: `commandId`, `accountId`, y por plato `commandItemId`, `productId`, `quantity`. Orden de bloqueos (`docs/20` §9): cuenta, luego producto, luego artículos por id ascendente. Se define también un evento interno análogo de cancelación de plato (carga: `commandItemId`, `commandId`, `accountId`) para que la 4B reponga; sin suscriptor en esta fase.
- **S13** Restricciones: "No implementes código" mientras no se apruebe la ficha; sin pruebas, sin cambios de base de datos, sin Engram, sin commit ni push, sin iniciar la 4B.

## Decisiones aprobadas (2026-12-04)

Aprobadas por el dueño. `docs/08` **no se modifica todavía** por orden suya; esta ficha es el registro hasta que él autorice actualizarlo.

| DP | Decisión aprobada |
|---|---|
| DP-01 | El responsable de la cuenta es quien la abre; solo él marca `DELIVERED` y recibe las alertas. |
| DP-05 | `PAYMENT_REQUESTED` bloquea nuevas comandas; el mesero puede reabrir. |
| DP-02 | Los productos que no pasan por cocina nacen `READY`, sin alerta, y el mesero marca `DELIVERED`. |
| DP-04 | El mesero solo cancela platos `PENDING`; después requiere aprobación de Admin. |
| DP-09 | Una línea con cantidad comparte estado; estados distintos requieren líneas separadas. |
| DP-21 | Observación opcional, texto libre de máximo 140 caracteres. |
| DP-12 | Sin escalamiento automático; la alerta se recupera al reconectar. |
| DP-20 | Colores en cocina: normal <10 minutos, aviso 10–15 minutos, crítico >15 minutos. |
| DP-03 | No se permite retroceso de estado; las correcciones corresponden a Admin. |
| DP-13 | Servicio en mesa, con mesas, QR y cocina activa. |
| DP-08 / D2 | Reconciliación aprobada: el descuento ocurre al enviar la comanda; se implementa en la 4B (ver S11). |

Aclaración pendiente (no se inventa): `docs/06` §4 y `docs/04` permiten a ADMIN cancelar platos posteriores a `PENDING`, y DP-04 dice "requiere aprobación de Admin". Los docs no definen un flujo de solicitud y aprobación. El alcance documentado es el rechazo `409 REQUIRES_APPROVAL` para el mesero y la cancelación por ADMIN que ya describe el contrato; un flujo de solicitud y aprobación no está en el alcance. Confirmar con el dueño antes de T7.

## Dependencias

- Hechas: E0 (auth, roles), E1 (menú: `kind`, `routes_to_kitchen`), E3 (mesas, QR, PIN, pase) y la 4A (la carta ya sabe qué está agotado, solo informativo).
- Internas: E4 → E5 → E6. Una comanda solo se envía a una cuenta `OPEN`; la notificación nace del paso a `READY` y su destinatario es `account.waiter_id` en ese momento.
- La numeración de migración sigue a V8 (V9 en adelante). La base de desarrollo `mongui` no tiene V7 ni V8 (pendiente técnico aparte); las migraciones de la fase se prueban contra `mongui_test`.
- Reutiliza el mecanismo de `Idempotency-Key` que ya existe en los movimientos de inventario.

## Tasks

Cada entrega es una unidad de comportamiento con sus pruebas y documentación, de unas 400 líneas o menos cuando sea posible. Ruta por defecto: inline; solo un escritor delegado si dos unidades son independientes y con superficies disjuntas (por ejemplo frontend de mesero y de cocina).

- [ ] **T1** (S2, S3, S4, S5) Esquema aditivo V9: `account` (con `ticket_number` desde secuencia, `version`, índice único parcial de una cuenta no cerrada por mesa), `command` (`UNIQUE(account_id, idempotency_key)`), `command_item` (`routes_to_kitchen`, estado) y `notification` (`UNIQUE(kind, command_item_id)`, `event_seq`), con su prueba de migración · inline
- [ ] **T2** (S2, S5, S6, S8) E4-1 y E4-2: abrir cuenta, listar, detalle con total y `version`; la mesa se muestra `OCCUPIED` en `TableResponse`; permisos WAITER (propias), CASHIER y ADMIN · inline
- [ ] **T3** (S2, S9) E4-3: `request-close` y `reopen`, `PAYMENT_REQUESTED` bloquea comandas (`409 ACCOUNT_NOT_OPEN`) · inline
- [ ] **T4** (S3, S5, S11, S12) E5-1, E5-2 y E5-3: enviar comanda idempotente, precio congelado, observación opcional ≤140, bloqueo de fila y evento interno de envío (sin suscriptor, sin descuento) · inline
- [ ] **T5** (S3, S5, S6) E5-4, E5-5 y E5-6: tablero de cocina sin precios (DP-20), transiciones condicionales, DP-02 (productos sin cocina nacen `READY`), `DELIVERED` por el responsable · inline
- [ ] **T6** (S4, S6) E6-1, E6-2 y E6-4: notificación por plato, canal `GET /stream` con `Last-Event-ID` y heartbeat, `GET /notifications`, `POST /notifications/{id}/received`, `GET /waiter/ready-items` · inline
- [ ] **T7** (S3, S12) E5-7: `POST /items/{id}/cancel` (mesero en `PENDING`; `409 REQUIRES_APPROVAL` después; ADMIN según contrato) y evento interno de cancelación, sin reposición · inline
- [ ] **T8** (S4) E6-3, E6-5 y E6-6: banner "¡Pedido listo!", pestaña "Listos", estados de notificación en cocina y resumen "comanda completa"; frontend del mesero (cuentas, carrito, envío) · inline o escritor delegado
- [ ] **T9** (S8) **Condicional** E3-4 limitado: emisión de `table.changed` al abrir una cuenta, solo si es necesario para la coherencia con la apertura de cuenta y el canal SSE; sin pantallas nuevas · inline
- [ ] **T10** (S1, S3) Frontend de cocina (tablero con colores DP-20) · inline o escritor delegado
- [ ] **T11** Pruebas de concurrencia (doble envío H2, adiciones simultáneas FA-07, notificación única CA-08), documentación y cierre

## Risk

- T1: `Risk: none` (migración puramente aditiva sobre tablas nuevas); item 5 solo si toca la configuración de arranque.
- T2, T5, T6: item 2 (permisos nuevos por rol en `SecurityConfig`: WAITER, KITCHEN, CASHIER, ADMIN).
- T2, T3, T4, T6, T7: item 4 (concurrencia: bloqueo de fila de `account`, orden de bloqueos, transición condicional, orden de eventos SSE).
- T4: además item 3 si el evento de envío cambia código compartido con inventario (no debería: no hay suscriptor).
- Demás tareas: `Risk: none` salvo que el diff toque código compartido de la Fase 3 o 4A.
- Sin herramienta de evaluación nativa: verificación por pruebas propias y un verificador independiente al final de la fase por los items 2 y 4.

## Fuera de alcance

E5-8 historial de cocina; E6-7 escalamiento; E7 pagos y cierre de cuentas; E8 caja; E9 reportes e impresión; E10 Web Push y modo offline; descuento de stock, reposición, bloqueo por falta de stock, `SALE`/`SALE_REVERSAL` y `OUT_OF_STOCK` (4B); otras historias de E3; cierre administrativo de cuentas; flujo de solicitud/aprobación de cancelación; DP-06, DP-07, DP-11, DP-22 a DP-25; pendientes técnicos H3 a H5 y V7/V8 en `mongui`.

## Dependencias para la futura Fase 4B

- Suscriptor de inventario al evento de envío, dentro de la misma transacción, con el orden de bloqueos cuenta → producto → artículos ascendentes; si falta stock se rechaza toda la comanda.
- Tipos `SALE` y `SALE_REVERSAL`, `command_item_id` en `inventory_movement`, ensanchar `ck_movement_type_reason` (X4) y la clave única `(command_item_id, inventory_item_id, type)`, que reemplaza la de `docs/03`.
- Sumar la demanda por artículo antes de verificar; rechazo `ITEM_INACTIVE` (D6) y `OUT_OF_STOCK` en la comanda.
- Reposición al cancelar un `PENDING` leyendo los movimientos originales, no la receta actual (D2, R11), suscrita al evento de cancelación.

## Riesgos y condiciones de cierre

Riesgos:
- Sin E7 ninguna cuenta se cierra: la mesa queda ocupada (S9). Las pruebas deben usar datos aislados.
- `ticket_number` frente a `docs/14` §6: contradicción documental abierta (S10).
- `event_seq`: `docs/06` §7.1 dice "monótono por destinatario" y `docs/03` lo define como `bigserial`; se decide al diseñar T6 sin cambiar criterios.
- SSE con sesión por cookie: comportamiento con proxy y timeouts por confirmar (`docs/17`). Limitaciones de `docs/06` §7.4 (vibración en iOS, segundo plano, 6 conexiones HTTP/1.1).
- La prueba E0-3 de `docs/07` incluye el caso H1 (cobro contra comanda), que necesita E7: en esta fase solo se cubre H2 (doble envío) y las adiciones simultáneas.
- Las migraciones se apilan sobre una base `mongui` que aún no tiene V7 ni V8.

Condiciones de cierre:
- T1 a T11 hechas con resultado observado; backend `clean verify` y frontend (Vitest, build, Playwright) en verde; pruebas de concurrencia de T11 en verde.
- Criterios CA-02 a CA-11, CA-15, FA-01 a FA-04, FA-06, FA-07 y FA-09 verificados.
- Verificador independiente por los items 2 y 4, con sus hallazgos resueltos o aceptados por el dueño.
- Documentos actualizados (`docs/06` §3, §4 y §7 al estado implementado).
- Aprobación del dueño antes de marcarla cerrada. La 4B no se inicia en esta fase.

## Pendientes de reconciliación documental

- `docs/08`: marcar como aprobadas las decisiones de la tabla de arriba y DP-08 como confirmada por D2 (no se toca hasta que el dueño lo autorice).
- `docs/14` §6 frente a `docs/03` y `docs/06` sobre `ticket_number` (S10).
- `docs/02` FA-05 y la propuesta de DP-12 ("sin reasignación automática"): FA-05 queda anotado como no aplicable en esta fase.
- Sin resolver, a confirmar con el dueño: si T9 (`table.changed`) se implementa, y el alcance exacto de la cancelación por ADMIN en T7.

## Log

- L1 (2026-12-04) Aprobación del dueño, textual en lo esencial: "Autorizo preparar la definición formal de la fase con las siguientes decisiones de alcance. No comiences implementación todavía." Alcance: E4-1 a E4-3, E5-1 a E5-7, E6-1 a E6-6; E5-8 y E6-7 fuera; E3-4 solo si es necesario. DP aprobadas: DP-01, DP-05, DP-02, DP-04, DP-09, DP-21, DP-12, DP-20, DP-03, DP-13, "pero no modifiques todavía `docs/08`". Cierre de cuentas: opción (a). `ticket_number` se mantiene. DP-08 y D2: reconciliación aprobada, descuento y reposición en la 4B. Evento de envío interno, sin mensajería externa. Entregable: esta ficha y "Actualiza únicamente los documentos necesarios para formalizar la fase y reconciliar las decisiones aprobadas. No reescribas todo el backlog."
- L2 (2026-12-04) Ficha creada. Documentos ajustados para reconciliar: `docs/02` (RN-09, CA-16, FA-01 y FA-05), `docs/06` (§3, §4 y la trazabilidad de RP-08) y `docs/07` (E2-3 y una nota sobre la Fase 5). `docs/08` sin tocar. Sin código, sin pruebas, sin cambios de base de datos, sin Engram, sin commit ni push.
