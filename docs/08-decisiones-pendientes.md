# 08 — Registro de decisiones pendientes (requieren aprobación del dueño)

> Ninguna está aprobada. La columna **Propuesta** es lo que el diseño asume provisionalmente; la demo lo implementa y lo marca "PROPUESTA". Estado: `PENDIENTE` hasta que el dueño responda.
> Formato: una pregunta, una opción recomendada, y el impacto si se decide distinto.

## A. Bloquean el diseño del flujo principal

| ID | Pregunta | Propuesta (provisional) | Alternativas / impacto | Estado |
|---|---|---|---|---|
| DP-13 | ¿El restaurante opera realmente con **servicio en mesa** y mesero asignado por mesa? (La Cava terminó como plazoleta y ocultó mesas/QR/cocina.) | Sí: mesas físicas, QR, cocina activa (RC-09/10/11) | Si es mixto (mostrador + mesa), hay que añadir cuenta "para llevar" sin mesa (cambia `account.table_id` a opcional) | PENDIENTE |
| DP-01 | ¿Quién es el "mesero responsable"? ¿Solo quien abre la cuenta? ¿Otro mesero puede entregar/ayudar? | El que abre la cuenta; solo él marca `DELIVERED` y recibe alertas (RP-01) | Mesas por zona; cualquiera entrega; reasignación por el Admin. Afecta alertas y permisos | PENDIENTE |
| DP-02 | ¿Los productos que no pasan por cocina (gaseosa, agua) llevan estado y quién los entrega? | Nacen `READY` sin alerta; el mesero marca `DELIVERED` (RP-02) | Nacen `DELIVERED` directamente (menos clics, sin trazabilidad) | PENDIENTE |
| DP-04 | ¿Quién puede cancelar un plato ya en preparación/listo y qué pasa con el stock? | Mesero solo en `PENDING`; después, aprobación del Admin (RP-04) | Cocina puede rechazar; el mesero cancela siempre con motivo | PENDIENTE |
| DP-05 | ¿Qué ocurre al pedir el cierre? ¿Se bloquean nuevas comandas? ¿Puede reabrirse? | `PAYMENT_REQUESTED` bloquea comandas; el mesero puede reabrir (RP-05) | No bloquear (más flexible, más riesgo de carreras) | PENDIENTE |
| DP-06 | ¿Se puede cobrar con platos sin entregar? | Sí, con confirmación explícita (RP-06) | Prohibido; o permitido solo al Admin | PENDIENTE |
| DP-07 | ¿Se permite pagar una cuenta con **varios medios** (efectivo + Nequi)? (No es división de cuenta.) | Sí (RP-07) | Un solo medio por cuenta. Simplifica `payment_line` | PENDIENTE |

## B. Reglas de detalle

| ID | Pregunta | Propuesta | Impacto | Estado |
|---|---|---|---|---|
| DP-03 | ¿Cocina puede retroceder un estado por error (`READY→IN_PREPARATION`)? | No (RP-03); corrección por Admin | Con retroceso: ¿se anula la notificación? ¿se re-notifica? | PENDIENTE |
| DP-08 | ¿Cuándo se descuenta el stock: al enviar, al preparar o al entregar? | Al enviar (RP-08), como La Cava | Al entregar: riesgo de vender sin stock | PENDIENTE |
| DP-09 | ¿La cantidad de una línea comparte estado? (2 hamburguesas = 1 línea con un estado) | Sí; para estados distintos, líneas separadas (RP-09) | Una fila por unidad: más precisión, más ruido en cocina | PENDIENTE |
| DP-10 | ¿El QR puede abrir algo sin sesión (p. ej. menú para el cliente)? | No: solo identifica la mesa para un mesero autenticado (RP-10) | Cliente que escanea y pide: cambia por completo seguridad y alcance | PENDIENTE |
| DP-11 | ¿Una o varias cajas simultáneas? ¿El cobro exige caja abierta? | Una; sí exige (RP-11) | Varias cajas/turnos: `cash_session` por cajero | PENDIENTE |
| DP-12 | Si el mesero responsable no está conectado/ausente: ¿se escala? ¿a quién y tras cuánto? | Queda pendiente y se recupera al reconectar; sin reasignación automática (RP-12) | Escalar al Admin/otro mesero tras N min | PENDIENTE |
| DP-20 | Umbrales de alerta de antigüedad en cocina (color) | Normal <10 min, aviso 10–15, crítico >15 | Solo UI | PENDIENTE |
| DP-21 | El prompt dice "Observaciones: *Sí, obligatorias como funcionalidad opcional*". ¿Se interpreta como campo **opcional** (nunca obligatorio)? | Opcional, texto libre ≤140 caracteres | Si algún producto exige observación (p. ej. "punto de cocción") hace falta una marca por producto | PENDIENTE |
| DP-22 | ¿Cuál es el "turno" de cocina para el historial? | Sin definir (ver `09` C-05); propuesta: día calendario operativo | Requiere entidad `shift` o corte por apertura de caja | PENDIENTE |

## C. Alcance y tecnología

| ID | Pregunta | Propuesta | Impacto | Estado |
|---|---|---|---|---|
| DP-14 | ¿Se necesita alerta con la app cerrada/pantalla bloqueada (Web Push)? | No en MVP: alerta in-app | Web Push exige Service Worker, permisos, y en iOS PWA instalada; no garantizado | PENDIENTE |
| DP-15 | ¿Debe funcionar sin Wi-Fi (offline)? | No: sin conexión no se envían comandas | Offline obliga a cola local y resolución de conflictos | PENDIENTE |
| DP-16 | ¿Un usuario puede tener más de un rol (p. ej. cajero + mesero)? | Un rol por usuario | Multi-rol: tabla `user_role` y cambio de perfil | PENDIENTE |
| DP-17 | Tecnología y arquitectura (stack, BD, monolito) | Monolito modular; BD relacional con transacciones y bloqueo de fila; SSE | Cualquier cambio exige revisar los mecanismos de `03` §6 | PENDIENTE |
| DP-18 | ¿Tabla explícita "detalle de cuenta" o basta con `command_item`? | Basta con `command_item` (sin duplicar datos) | Tabla aparte solo si se quiere auditar líneas independientes de comandas | PENDIENTE |
| DP-19 | Nombre y logo del restaurante | "Mesa Viva" es un **nombre de trabajo** | Solo marca | PENDIENTE |

## D. Legales y fiscales (no tocadas en el diseño)

| ID | Pregunta | Estado |
|---|---|---|
| DP-23 | ¿El comprobante debe ser **factura electrónica DIAN**? (S-07 asume recibo interno) | PENDIENTE |
| DP-24 | ¿Impoconsumo/IVA desglosado en comprobante y reportes? (S-06) | PENDIENTE |
| DP-25 | ¿Impresión de comanda en cocina es requisito del MVP o la pantalla basta? (S-05) | PENDIENTE |

## Cómo responder

Basta con indicar `DP-xx: aprobada / cambiar a …`. Al aprobarse una propuesta, el ID `RP-xx` de `01` pasa a **CONFIRMADA** y se actualizan `02`, `06` y la demo.
