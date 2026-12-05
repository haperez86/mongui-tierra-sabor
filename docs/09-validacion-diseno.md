# 09 — Validación final de coherencia del diseño

> Fecha de ejecución: 2026-12-02. Alcance: `docs/01`–`08`, `demo/restaurante-demo.html`.
> Principio: nada se declara completado sin evidencia. Lo no verificado se dice como tal.

## 1. Evidencia recogida

| ID | Qué se hizo | Resultado |
|---|---|---|
| EV-1 | Autoprueba de la lógica de la demo (`demo/restaurante-demo.html?selftest=1`) en Chrome headless | **48 PASS, 0 FAIL** (ver §2) |
| EV-2 | Prueba de mutación: reintroduje el defecto de versión (C-01) en una copia | La autoprueba falló (1 FAIL) → la prueba detecta el defecto |
| EV-3 | Capturas de pantalla de la demo (escritorio dividido: mesero + cocina) tras ejecutar los manejadores reales de la UI (abrir cuenta → comanda → INICIAR → LISTO) | Se ve el banner "¡Pedido listo! Mesa 4 · Hamburguesa especial · Observación: Sin cebolla" y, en cocina, "Alerta a Carlos: recibida ✓" |
| EV-4 | Captura a 390 px reales (iframe) del perfil mesero | Sin desbordes; banner y tarjetas legibles |
| EV-5 | Verificación cruzada por script de IDs y nombres entre documentos y demo | Ver §3 |
| EV-6 | Commit de referencia de La Cava `32c6b77` | Existe y es el padre inmediato de HEAD del checkout local |

### Lo que la evidencia NO cubre (limitaciones)

- **L-1** La autoprueba ejecuta las funciones de dominio y renderiza todas las pantallas, pero **no simula clics reales** de un humano. Los manejadores de la UI se ejercitaron solo en el escenario de las capturas (EV-3/4).
- **L-2** **Sonido y vibración**: están implementados (Web Audio 880/1175 Hz; `navigator.vibrate`), pero en headless no se puede oír ni sentir. **No verificado en dispositivo real.** El destello visual sí se verificó por inspección de código y captura estática.
- **L-3** **Diagramas Mermaid (11 bloques en `03` y `04`)**: no se pudo validar su sintaxis con el parser (el intento de cargar la librería desde un CDN fue bloqueado y no lo rodeé). Ábrelos en GitHub o VS Code (extensión Mermaid) para confirmarlo.
- **L-4** No se probó en un celular físico ni en Safari/Firefox; solo Chrome.
- **L-5** De La Cava leí D61–D69, D77 y H1/H2 por búsqueda de texto, no los 12 documentos completos.
- **L-6** No se creó el archivo de seguimiento `odd/tasks/…` del flujo de trabajo del asistente: el proyecto no es un repositorio git y los entregables solicitados son los propios documentos.

## 2. Qué demuestra la autoprueba (agrupado)

| Tema | Pruebas |
|---|---|
| Admin: mesas y QR | crear mesa; número duplicado; QR resuelve a la mesa; regenerar invalida el anterior |
| Mesero: cuenta | abrir cuenta; el segundo mesero recibe `TABLE_OCCUPIED` con el nombre |
| Comanda | varios platos + observación; doble envío (misma clave) → una comanda; observación >140; sin stock rechaza todo; gaseosa nace `READY` sin alerta |
| Estados por plato | cada plato cambia por separado; cocina no salta estados; mesero no puede marcar `READY` |
| **Alerta** | un `READY` → una notificación al mesero responsable con mesa, plato, observación; segundo `READY` → `409 STALE_STATE` sin segunda notificación; otro mesero no la recibe; resumen de comanda completa una sola vez; estado `RECEIVED`; banner con los tres datos; contador en "Listos" |
| Conexión | sin conexión la alerta queda `CREATED`; al reconectar se recupera **una** vez; reconectar de nuevo no duplica |
| Entrega y nuevas comandas | `DELIVERED` → `ATTENDED`; un mesero ajeno no puede entregar; se agrega segunda comanda y sube el total |
| Cancelación | `PENDING` se cancela y repone stock; después → `REQUIRES_APPROVAL` |
| Cobro | sin caja abierta falla; versión vieja → `STALE_ACCOUNT`; con cierre solicitado no se aceptan comandas; suma ≠ total → `PAYMENT_MISMATCH`; plato sin entregar exige confirmación; efectivo + Nequi cierra y libera mesa; reintento no duplica; cuenta cerrada no se cobra otra vez |
| Caja | esperado = apertura + efectivo cobrado; arqueo calcula diferencia |
| Seguridad de datos | la pantalla de cocina no contiene precios |
| Estados de versión | los cambios de estado de preparación no alteran `version` de la cuenta |

## 3. Verificación cruzada (script, EV-5)

| Comprobación | Resultado |
|---|---|
| Todo `DP-xx` citado existe en `08` | ✔ (25 definidos, 0 huérfanos) |
| Todo `RP-xx` citado está definido en `01` | ✔ |
| Eventos SSE del catálogo de `06` vs. los emitidos por la demo | ✔ idénticos (8 y 8) |
| Códigos de error usados por la demo vs. `06` | ✔ todos los de la demo están en `06` |
| Códigos de `06` sin uso en la demo | `FORBIDDEN_ROLE`, `UNAUTHENTICATED` (no hay login en la demo), `IDEMPOTENCY_KEY_REUSED` |
| `CA-01…CA-17` cubiertos por pruebas | ✔ (CA-01, 02, 04, 15 están cubiertas con etiquetas "1", "2", "3-4" y "UI cocina no muestra precios" en la autoprueba, no por su ID) |
| `RP-xx` visibles como "PROPUESTA" en la demo | RP-02, 05, 06, 07, 08, 11 sí. RP-01, 03, 04, 09, 10, 12 están **aplicadas** por la lógica pero **sin etiqueta** en pantalla |

## 4. Matriz de coherencia

✔ coherente · ◐ coherente con salvedad · ✘ incoherente o ausente.

| Aspecto | Reglas (02) | Roles/permisos (02 §4) | Flujos (04) | Modelo (03) | Pantallas (05) | Demo | API (06) |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Mesas y QR | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ QR ilustrativo | ✔ |
| Cuenta y responsable | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Comanda con varios platos | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Estado por plato | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Observación por plato | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Alerta cocina→mesero | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ sonido/vibración sin verificar en dispositivo | ✔ |
| Idempotencia / concurrencia | ✔ | — | ✔ | ✔ | ◐ | ✔ | ✔ |
| Inventario por producto | ✔ | ✔ | ◐ | ✔ | ◐ | ◐ solo `SALE`/reposición; sin entradas/ajustes | ✔ |
| Pagos y medios | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Caja y arqueo | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ cajero sí; consulta del Admin no | ✔ |
| Medios de pago (config. Admin) | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ lista fija | ✔ |
| Reportes | ◐ | ✔ | ◐ | ✘ sin entidades de reporte | ◐ | ✘ | ✘ |
| Usuarios y roles | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ lectura | ✘ sin endpoints |
| Menú/categorías (CRUD) | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ lectura | ✘ sin endpoints |

## 5. Hallazgos

### 5.1 Contradicciones y errores encontrados y **ya corregidos**

| ID | Hallazgo | Corrección |
|---|---|---|
| C-01 | **Error de diseño:** la demo incrementaba `version` de la cuenta en *cada* cambio de estado de un plato. El cajero habría recibido `STALE_ACCOUNT` falsos cada vez que cocina avanzaba un plato. | `version` ahora solo cambia con lo cobrable o el estado de la cuenta; regla escrita en `03` (tabla `account`); prueba con mutación (EV-2) |
| C-02 | `02` §4 daba al cajero el "mapa de mesas", pero ni el prompt ni la demo lo contemplan | Matriz corregida: solo la mesa de cada cuenta |
| C-03 | La demo mostraba el enum crudo `RECEIVED` al mesero | Texto en español |
| C-04 | En `01` afirmé que el commit `32c6b77` no estaba en el checkout local sin haberlo comprobado | Verificado: existe; texto corregido |

### 5.2 Funcionalidades ausentes o sin definir (abiertas)

| ID | Hallazgo | Dónde | Propuesta |
|---|---|---|---|
| C-05 | **"Turno" de cocina no está definido.** `02`/`06` hablan de "historial del turno" y de `shift=current`, pero `03` no tiene entidad ni regla de turno | 02, 06 vs. 03 | DP-22 |
| C-06 | **Escalamiento de alerta no entregada** (FA-05) se menciona en `02` y backlog E6-7, pero no hay evento ni campo en `06`/`03` | 02, 07 vs. 03, 06 | Depende de DP-12; definir `notification.escalated_at` y evento al Admin |
| C-07 | **Sin endpoint para reimprimir/consultar comprobante** (`GET /payments/{id}/receipt`) | 06 | Agregar al aprobarse el diseño |
| C-08 | **Sin contratos de autenticación, usuarios, categorías/productos ni reportes** en `06` (el prompt no los exigía explícitamente, pero M1/M2/M10 los necesitan) | 06 | Ampliar en la fase de especificación OpenSpec |
| C-09 | La lógica de la demo no valida estado de cuenta al cancelar plato ni al cambiar estados de cocina sobre una cuenta ya cerrada (la UI lo oculta, pero la regla no está escrita en `02`) | 02, demo | Definir en `02`: transiciones prohibidas sobre cuentas `CLOSED`. **Resuelto solo para la cancelación de platos en la Fase 5 (2026-12-05):** no se cancela con la cuenta en `PAYMENT_REQUESTED` ni `CLOSED`, por ningún rol; las demás transiciones sobre cuentas cerradas siguen sin definir |
| C-10 | Cuando el cajero cierra la cuenta, el mesero recibe `account.closed`, pero la demo no reacciona en pantalla; un carrito abierto falla recién al enviar (`ACCOUNT_NOT_OPEN`) | 05, demo | Diseñar aviso "La cuenta fue cerrada" en la pestaña Cuenta |
| C-11 | **Pantallas sin versión funcional:** Admin → Reportes, Medios de pago, Caja/Arqueo/Historial; entradas/salidas/ajustes de inventario; formularios de edición de menú | 05 §5 | Declarado `✘`/`◐`; priorizar según DP |
| C-12 | Líneas con cantidad >1 comparten un solo estado (RP-09); ¿qué pasa si cocina termina 1 de 2 hamburguesas? | 02 | DP-09 |
| C-13 | La aprobación de cancelación posterior a `PENDING` (DP-04) no tiene pantalla ni flujo, solo el error `REQUIRES_APPROVAL` | 02, 06, demo | Diseñar tras DP-04. **Resuelto para la Fase 5 (2026-12-05):** no hay solicitud ni aprobación; el ADMIN cancela directamente y el mesero recibe `409 REQUIRES_APPROVAL` (ver `odd/tasks/fase-5-cuentas-comandas-cocina.md`) |
| C-14 | Mesero ausente o cambio de turno con cuentas abiertas: nadie más puede entregar ni cobrar a su nombre; los platos quedan "Listos" sin dueño activo | 02 | DP-01 / DP-12 |
| C-15 | RP-01, 03, 04, 09, 10, 12 no llevan etiqueta "PROPUESTA" en la demo (§3), por lo que el dueño no las distingue de reglas aprobadas en pantalla | demo | Añadir etiqueta |

### 5.3 Riesgos de diseño señalados (no son defectos corregibles ahora)

- **R-A** La protección real contra H1/H2 depende de la persistencia (índices únicos, bloqueo de fila). La demo solo **simula** la lógica en JavaScript; no demuestra que la base de datos real lo garantice. Hay que probarlo con pruebas de concurrencia reales (E0-3).
- **R-B** SSE depende de que la página siga viva: con el celular bloqueado el sistema operativo corta la conexión; la recuperación al volver funciona, pero **no es una alerta inmediata** (DP-14).
- **R-C** `Idempotency-Key` guardada en memoria del carrito: si el mesero recarga la página entre el envío y la respuesta, pierde la clave y un reintento podría duplicar. Mitigación a diseñar: persistir la clave en `sessionStorage`.
- **R-D** Reglas propuestas que cambian el comportamiento ante el cliente (cobrar con platos sin entregar, cancelación) se implementaron como si fueran razonables; si el dueño decide otra cosa se reabren pruebas, demo y contratos.

## 6. Informe de cumplimiento

Estados permitidos: COMPLETADO, PARCIAL, PENDIENTE.

| Entregable | Estado | Archivo o ruta | Observaciones |
|---|---|---|---|
| 1. Descubrimiento y decisiones | COMPLETADO | `docs/01-descubrimiento-decisiones.md` | Reglas confirmadas/propuestas/supuestos/riesgos/diferencias con La Cava. Lectura de La Cava parcial (L-5) |
| 2. Especificación funcional | COMPLETADO | `docs/02-especificacion-funcional.md` | Objetivo, alcance, roles, permisos, módulos, reglas, flujos, alternativos, 17 criterios. Vacíos C-05, C-06, C-09 abiertos |
| 3. Modelo de dominio y arquitectura | COMPLETADO | `docs/03-modelo-dominio-arquitectura.md` | 17 entidades pedidas cubiertas; cuenta/comanda/plato explicado; mecanismos H1/H2. Diagramas Mermaid sin validar (L-3) |
| 4. Flujos por rol | PARCIAL | `docs/04-flujos-roles-permisos.md` | Contenido completo (4 roles + interacción + alerta), pero los 6 diagramas Mermaid **no se validaron** (L-3) |
| 5. Diseño UX/UI y sistema visual | PARCIAL | `docs/05-diseno-ux-ui.md` | Sistema de diseño, navegación, wireframes (ASCII), responsive, estados. Pantallas de Reportes/Medios de pago/Caja admin solo en texto (C-11); wireframes no son mockups gráficos |
| 6. Contratos de API y SSE | COMPLETADO | `docs/06-contratos-api-sse.md` | Cubre mesas, cuentas, comandas, platos/estados, inventario, pagos, caja, SSE con ejemplos. Faltan auth/usuarios/menú/reportes/comprobante (C-07, C-08) |
| 7. Backlog | COMPLETADO | `docs/07-backlog-implementacion.md` | 11 épicas con HU, criterios, dependencias, prioridad y orden. Aún no convertido a *changes* de OpenSpec |
| 8. Decisiones pendientes | COMPLETADO | `docs/08-decisiones-pendientes.md` | 25 decisiones, ninguna aprobada |
| 9. Validación | COMPLETADO | `docs/09-validacion-diseno.md` | Este documento |
| Demo HTML — flujo de los 4 roles | COMPLETADO | `demo/restaurante-demo.html` | Los 11 pasos pedidos probados (EV-1, EV-3); archivo único sin dependencias ni backend |
| Demo — alerta cocina→mesero | PARCIAL | `demo/restaurante-demo.html` | Alerta visual con mesa, plato, observación; deduplicación; reconexión: **probados**. Sonido y vibración: implementados, **no verificados en dispositivo** (L-2) |
| Demo — pantallas de Admin completas | PARCIAL | `demo/restaurante-demo.html` | Mesas/QR, dashboard, menú (lectura), permisos: sí. Reportes, medios de pago, caja admin: no (C-11). QR ilustrativo, no escaneable |
| README | COMPLETADO | `README.md` | Índice y cómo abrir la demo |
| Documento original `00-prompt-diseno.md` | COMPLETADO | `docs/00-prompt-diseno.md` | Intacto (no se modificó) |

## 7. Conclusión

El diseño es **revisable**, no está "terminado": hay 25 decisiones pendientes del dueño, 11 hallazgos abiertos (C-05 … C-15) y verificaciones que no pude hacer (sonido/vibración reales, render de diagramas, prueba en celular). La implementación no debe comenzar hasta que el dueño responda `08` y valide la demo.
