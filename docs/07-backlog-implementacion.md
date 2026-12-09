# 07 — Backlog de implementación

> PROPUESTO. No inicia hasta que el dueño valide el diseño. Pensado para trabajarse con OpenSpec / Spec Driven Development: cada épica es un *change* y cada historia (HU) enlaza a su regla (`RN-`, `RC-`, `RP-`) y criterio (`CA-`) de `02`.
> Prioridad: **P0** = imprescindible para el flujo completo del MVP · **P1** = necesario para operar · **P2** = deseable.
> Las historias con *(RP-xx)* dependen de una decisión pendiente de `08`; **no se implementan hasta aprobarla.**

## Orden sugerido

E0 → E1 → E2 → E3 → E4 → **E5 (comandas)** → **E6 (alerta)** → E7 → E8 → E9 → E10.
**Fase 5 (aprobada 2026-12-04):** cubre E4-1 a E4-3, E5-1 a E5-7 y E6-1 a E6-6, sin cobro; E5-8 y E6-7 quedan fuera. Ficha: `odd/tasks/fase-5-cuentas-comandas-cocina.md`.
Primera entrega vertical demostrable (hito M1): E0 + E1 + E3 + E4 + E5 + E6 + E7 mínimo (el flujo mesa→cocina→alerta→cobro).

| Épica | Nombre | Prioridad | Depende de |
|---|---|---|---|
| E0 | Fundaciones (auth, roles, esquema, CI de pruebas de concurrencia) | P0 | — |
| E1 | Menú y productos | P0 | E0 |
| E2 | Inventario por producto | P1 | E1 |
| E3 | Mesas y QR | P0 | E0 |
| E4 | Cuentas | P0 | E3 |
| E5 | Comandas y estados por plato | P0 | E1, E4 (E2 para stock) |
| E6 | Alerta cocina→mesero (SSE) | P0 | E5 |
| E7 | Pagos y cierre de cuenta | P0 | E4, E5 |
| E8 | Caja y arqueo | P1 | E7 |
| E9 | Reportes y comprobante impreso/observación impresa | P2 | E5, E7 |
| E10 | Web Push / robustez avanzada (DP-14/15) | P2 | E6 |
| E11 | Paridad funcional del administrador (Fase 7) | P1 | E4, E7, E8 |

---

## E0 — Fundaciones
| HU | Historia | Criterios de aceptación | Prio |
|---|---|---|---|
| E0-1 | Como usuario inicio sesión y veo solo lo de mi rol | Login; 403 `FORBIDDEN_ROLE` en rutas ajenas; cookie `HttpOnly` | P0 |
| E0-2 | Como administrador gestiono usuarios y roles | CRUD de usuarios; baja lógica; asignación de rol | P0 |
| E0-3 | Como equipo, tengo una batería de pruebas de concurrencia | Pruebas que reproducen H1 (cobro vs. comanda) y H2 (doble envío) fallan sin la protección y pasan con ella | P0 |
| E0-4 | Contrato de errores y de `Idempotency-Key` común | Formato de error de `06` §1; replay devuelve `Idempotent-Replayed` | P0 |

## E1 — Menú y productos
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E1-1 | Admin gestiona categorías | CRUD, orden, activar/desactivar | P0 |
| E1-2 | Admin gestiona productos con `kind` (`DISH`/`DIRECT`), precio, `track_stock` | Validaciones; un `DISH` aparece en cocina, un `DIRECT` no (RP-02) | P0 |
| E1-3 | Mesero y cajero consultan el menú; cocina sin precios | CA-15 | P0 |

## E2 — Inventario por producto
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E2-1 | Admin registra entradas, salidas y ajustes | Movimiento inmutable; `quantity_on_hand ≥ 0` | P1 |
| E2-2 | Admin consulta historial de movimientos | Filtro por producto y fecha; incluye `SALE`/`SALE_REVERSAL` | P1 |
| E2-3 | Descuento automático al enviar comanda *(RP-08)* | CA-16; único `(command_item_id, type)`; **se implementa en la Fase 4B** (ver `docs/20` §10); la Fase 5 solo define el evento de envío | P1 |

## E3 — Mesas y QR
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E3-1 | Admin crea/edita/desactiva mesas | CA-01; número único (`TABLE_NUMBER_TAKEN`) | P0 |
| E3-2 | Admin genera, consulta y regenera el QR | Un QR activo por mesa; regenerar invalida el anterior; imprimible | P0 |
| E3-3 | Mesero identifica la mesa leyendo el QR *(RP-10)* | `GET /tables/by-qr/{token}`; `QR_INVALID`; cámara vía navegador | P1 |
| E3-4 | Mesero y cajero ven el estado de mesas en tiempo real *(fuera de la Fase 5: ningún criterio la necesita)* | Evento `table.changed` | P1 |

## E4 — Cuentas
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E4-1 | Mesero abre cuenta en mesa libre *(RP-01)* | CA-02; índice único parcial; `TABLE_OCCUPIED` con nombre (CA-03) | P0 |
| E4-2 | Mesero consulta/retoma sus cuentas | Lista y detalle con `version` y total | P0 |
| E4-3 | Mesero solicita cierre / reabre *(RP-05)* | Estados `OPEN ↔ PAYMENT_REQUESTED`; bloquea comandas | P1 |

## E5 — Comandas y estados por plato
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E5-1 | Mesero envía comanda con varios platos y observaciones | CA-04; observación ≤140; precio congelado | P0 |
| E5-2 | Envío idempotente | CA-05 | P0 |
| E5-3 | Mesero agrega más comandas a la cuenta abierta | CA-11 | P0 |
| E5-4 | Cocina ve el tablero sin precios, con tiempos y observación resaltada | CA-15; colores por antigüedad (DP-20) | P0 |
| E5-5 | Cocina cambia el estado por plato | CA-06; transiciones de `06` §4; `409 STALE_STATE` | P0 |
| E5-6 | Mesero marca `DELIVERED` | CA-10; `NOT_RESPONSIBLE` | P0 |
| E5-7 | Mesero cancela plato `PENDING` *(RP-04)* | FA-01; cocina lo ve cancelado; la reposición de stock es de la Fase 4B | P1 |
| E5-8 | Historial del turno de cocina *(fuera de la Fase 5)* | Requiere definir "turno" (ver `09`, hallazgo C-05) | P1 |

## E6 — Alerta cocina → mesero (prioritaria)
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E6-1 | Al pasar a `READY` se crea una notificación por plato | CA-07/08; única por plato; misma transacción que el cambio de estado | P0 |
| E6-2 | Canal SSE con `Last-Event-ID`, heartbeat y reconexión con *backoff* | CA-09 | P0 |
| E6-3 | Banner "¡Pedido listo!" con mesa, plato y observación; sonido; vibración si disponible; pulso visual | Criterios de `05` §6 | P0 |
| E6-4 | Pestaña "Listos" derivada del estado de los platos | Funciona sin SSE (recarga) | P0 |
| E6-5 | Estados `CREATED/RECEIVED/ATTENDED` visibles en cocina | Demo: "Alerta a Carlos: recibida ✓" | P1 |
| E6-6 | Resumen "comanda completa" | RN-06 | P1 |
| E6-7 | Escalamiento si el mesero no recibe la alerta en N minutos *(DP-12; fuera de la Fase 5)* | Evento al Admin | P2 |

## E7 — Pagos y cierre
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E7-1 | Cajero ve cuentas por cobrar con total y estado | Aviso `account.payment-requested` | P0 |
| E7-2 | Cajero registra pago con uno o varios medios *(RP-07)* | CA-13; Σ = total; `PAYMENT_MISMATCH` | P0 |
| E7-3 | Protección cobro vs. comanda | CA-12; bloqueo de cuenta; `expected_version` | P0 |
| E7-4 | Pago idempotente y único por cuenta | CA-14; `UNIQUE(account_id)` | P0 |
| E7-5 | Cobro con platos sin entregar *(RP-06)* | `UNDELIVERED_ITEMS` + confirmación | P1 |
| E7-6 | Comprobante | Recibo interno; reimpresión (gap C-07 de `09`) | P1 |
| E7-7 | Admin configura medios de pago | CRUD; `is_cash` | P1 |

## E8 — Caja y arqueo
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E8-1 | Administrador abre caja *(RP-11; antes del cajero, Fase 7B)* | Una abierta a la vez; cobro exige caja abierta (`CASH_CLOSED`) | P1 |
| E8-2 | Movimientos de caja (administrador) | Ingreso/egreso con concepto | P1 |
| E8-3 | Arqueo y cierre (administrador, `/arqueo`) | CA-17; `COUNT_REQUIRED`, `COUNT_STALE` | P1 |
| E8-4 | Historial de caja (solo administrador, `/arqueo/historial`) | Filtros por fecha, paginado, detalle de movimientos. Fase 7C | P1 |

## E9 — Reportes e impresión
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E9-1 | Reportes: ventas, productos, medios de pago, tiempos de cocina | Solo ADMIN | P2 |
| E9-2 | Comanda imprimible con observación visible (S-05) | Formato térmico = decisión pendiente | P2 |

## E10 — Robustez avanzada
| HU | Historia | Criterios | Prio |
|---|---|---|---|
| E10-1 | Web Push para alertas con app en segundo plano *(DP-14)* | Service Worker; permiso; documentar limitaciones iOS | P2 |
| E10-2 | Modo degradado sin conexión *(DP-15)* | Solo si el dueño lo exige | P2 |

## E11 — Paridad funcional del administrador (Fase 7)
| HU | Historia | Criterios | Estado |
|---|---|---|---|
| E11-1 | Supervisar cuentas y pedidos (7A) | `/cuentas` y `/pedidos` de solo lectura; `GET /orders` solo ADMIN; Mesas y Cocina como accesos del Dashboard | Hecho (pruebas unitarias y API simulada) |
| E11-2 | Caja y Arqueo del administrador (7B) | `/caja` y `/arqueo` solo ADMIN; CASHIER 403 en caja; el cajero cobra con la caja abierta por el ADMIN | Hecho (ídem) |
| E11-3 | Historial de caja (7C) | `/arqueo/historial`, `GET /cash-sessions` y `/{id}` solo ADMIN, paginado | Hecho (ídem) |
| E11-4 | Referencia de pago digital | Ver `docs/14` §5, decisión 5 | **Pendiente (evolución posterior)** |

Ninguna de estas historias se validó contra PostgreSQL real.

## Definición de hecho (propuesta)
Código + pruebas automáticas (incluidas las de concurrencia de E0-3) + actualización de `02`/`06` + criterio `CA-` verificado + sin migraciones sobre datos de La Cava.
