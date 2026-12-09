# 05 — Diseño UX/UI y sistema visual

> Nombre de trabajo de la marca: **Mesa Viva** (PROVISIONAL — DP-19; no hay nombre aprobado). La identidad es propia y no reutiliza la de La Cava. Los tokens de este documento son los mismos que usa `demo/restaurante-demo.html` (variables CSS `--*`).

## 1. Principios

1. **Cocina y mesero: grande y legible.** Botones ≥ 48 px de alto, texto ≥ 16 px, contraste AA.
2. **El estado se ve sin leer.** Color + texto + forma (nunca solo color).
3. **Un plato, una acción.** Cada plato muestra únicamente su siguiente acción válida.
4. **Operaciones críticas confirman** (abrir cuenta, cobrar, cancelar).
5. **Sin dependencias**: HTML/CSS/JS plano en la demo; el producto real decidirá su stack (DP-17).

## 2. Sistema de diseño

### 2.1 Paleta

| Token | Valor | Uso |
|---|---|---|
| `--brand` | `#0F4C5C` (verde petróleo) | Barra superior, acciones primarias |
| `--brand-2` | `#1B7A8C` | Hover, enlaces |
| `--accent` | `#E36414` (naranja) | Llamadas a la acción destacadas |
| `--bg` | `#F4F6F8` | Fondo de aplicación |
| `--surface` | `#FFFFFF` | Tarjetas |
| `--text` | `#1B2430` | Texto |
| `--muted` | `#5B6776` | Texto secundario |
| `--line` | `#D9DFE6` | Bordes |

### 2.2 Colores de estado

| Estado | Fondo | Texto/borde | Icono |
|---|---|---|---|
| `PENDING` Pendiente | `#E8ECF1` | `#475467` | ◔ |
| `IN_PREPARATION` En preparación | `#FEF0D6` | `#9A5B00` | ♨ |
| `READY` Listo | `#DCF5E3` | `#146C32` | ✔ |
| `DELIVERED` Entregado | `#DDE8FB` | `#1F4FA8` | ➜ |
| `CANCELLED` Cancelado | `#FBE0E0` | `#9B1C1C` | ✖ |
| Mesa libre | borde `#1F9D55` | — | ○ |
| Mesa ocupada (mía) | `#DDE8FB` | — | ● |
| Mesa ocupada (otro) | `#E8ECF1` | — | ● |
| Alerta "¡Pedido listo!" | `#146C32` fondo, texto blanco | — | 🔔 |

### 2.3 Tipografía

Pila del sistema (sin descargas): `system-ui, "Segoe UI", Roboto, sans-serif`.

| Rol | Tamaño / peso |
|---|---|
| Título de pantalla | 22 px / 700 |
| Subtítulo | 18 px / 600 |
| Cuerpo | 16 px / 400 |
| Etiqueta / badge | 13 px / 700, mayúsculas |
| Cocina: nombre de plato | 20 px / 700 |
| Cocina: observación | 18 px / 700 sobre fondo amarillo |
| Dinero | tabulares (`font-variant-numeric: tabular-nums`), formato `$ 28.000` |

### 2.4 Espaciado y forma

Escala 4 px: 4 · 8 · 12 · 16 · 24 · 32. Radio 12 px en tarjetas, 10 px en botones. Sombra ligera `0 1px 3px rgba(0,0,0,.12)`.

### 2.5 Componentes

| Componente | Especificación |
|---|---|
| Botón primario / secundario / peligro / ghost | Alto 48 px (cocina/mesero), 40 px (admin/caja); estados hover, active, disabled, loading |
| Badge de estado | Píldora con icono + texto (§2.2) |
| Tarjeta de mesa | Número grande, capacidad, estado, responsable (en mesas ocupadas, el nombre del mesero; lo devuelve `GET /tables` a WAITER y CASHIER) |
| Ticket de cocina (`kds-ticket`) | Cabecera: mesa + comanda + cronómetro; cuerpo: líneas de plato; borde izquierdo coloreado por antigüedad (normal < 10 min, aviso 10–15, crítico > 15; umbrales = DP-20) |
| Línea de plato | `cantidad × nombre`, observación resaltada, badge, botón de siguiente acción |
| Banner de alerta | Fijo arriba, verde, `¡Pedido listo!` + mesa + plato + observación + botones **Entendido** y **Ver cuenta** |
| Campana con contador | Platos `READY` aún no entregados |
| Modal de confirmación | Título, consecuencia en una frase, botón primario con verbo concreto |
| Tabla | Cabecera fija, filas 48 px, alineación numérica a la derecha |
| Formulario | Etiqueta arriba, ayuda debajo, error en rojo con texto |
| Indicador de conexión | Punto verde/ámbar/rojo + texto ("En línea", "Reconectando…", "Sin conexión") |

## 3. Arquitectura de navegación

| Rol | Dispositivo principal | Navegación | Secciones |
|---|---|---|---|
| Administrador | PC / tablet | Barra lateral | Dashboard · Cuentas · Pedidos · Caja · Arqueo de caja · Historial de caja · Menú · Inventario · Informes · Usuarios (Fase 7; Mesas y Cocina son accesos del Dashboard) |
| Mesero | **Celular** | Barra inferior de 3 pestañas | Mesas · Cuenta · Listos (con contador) |
| Cocina | Tablet / pantalla fija | Barra superior | Tablero · Historial |
| Cajero | PC / tablet | Barra superior | Inicio · Menú · Mesas · Cobros (la caja la opera el administrador desde la Fase 7B) |

Justificación de la organización (el prompt pide justificarla): se integran funciones afines para reducir pantallas.
- *Mesero*: "Selección de productos", "Observaciones" y "Creación de comanda" viven en **una sola vista** (la cuenta) porque se hacen en secuencia y cambiar de pantalla ralentiza al mesero. "Seguimiento de comandas" y "consumo de la mesa" son la misma lista de platos con estado.
- *Cocina*: "Pendientes / en preparación / listos" son **filtros del mismo tablero**, no pantallas.
- *Cajero*: "Detalle de cuenta", "Registro de pago" y "Comprobante" son un flujo de tres pasos en una vista con modal final.
- *Admin*: "Menú, categorías, productos, inventario, movimientos" comparten una vista con pestañas.

## 4. Wireframes

### 4.1 Mesero (móvil, 360 px)

```
┌───────────────────────────┐
│ Mesa Viva    Carlos  ● En línea │
├───────────────────────────┤
│ ┌───────────────────────┐ │
│ │ 🔔 ¡Pedido listo!      │ │  ← banner (si hay alertas sin atender)
│ │ Mesa 4                 │ │
│ │ Hamburguesa especial   │ │
│ │ Observación: sin cebolla│ │
│ │ [Entendido] [Ver cuenta]│ │
│ └───────────────────────┘ │
│  ┌────┐ ┌────┐ ┌────┐     │
│  │ 1  │ │ 2  │ │ 3  │     │  tarjetas de mesa
│  │libre│ │libre│ │Laura│    │
│  └────┘ └────┘ └────┘     │
│  [ Simular escaneo QR ▾ ]  │
├───────────────────────────┤
│  Mesas │ Cuenta │ Listos(2)│  ← barra inferior
└───────────────────────────┘
```

```
Cuenta — Mesa 4 · Ticket #1041 · OPEN        Total $ 45.000
┌ Comanda 1 ──────────────────────────────┐
│ 1× Hamburguesa especial   [En preparación]│
│    Obs: sin cebolla                      │
│ 1× Papas fritas           [Listo] [Entregado]│
│ 1× Gaseosa                [Entregado]     │
└──────────────────────────────────────────┘
[ + Agregar platos ]   [ Solicitar cierre ]
```

### 4.2 Cocina (tablet horizontal)

```
┌ Tablero │ Historial ────────────── Filtro: [Todos][Pend.][En prep.][Listos] ┐
│ ┌ MESA 4 · Comanda 1 · ⏱ 03:12 ┐ ┌ MESA 2 · Comanda 1 · ⏱ 11:40 ┐          │
│ │ 1× Hamburguesa especial       │ │ 2× Pechuga a la plancha       │          │
│ │ ⚠ OBS: SIN CEBOLLA            │ │ ⚠ OBS: carne bien asada        │          │
│ │ [ INICIAR ]                   │ │ [ LISTO ]                      │          │
│ └───────────────────────────────┘ └────────────────────────────────┘          │
```

### 4.3 Cajero (PC)

```
Cuentas │ Caja                         Caja: ABIERTA  Efectivo esperado $ 120.000
┌ Cuentas por cobrar ─────────┐ ┌ Detalle Mesa 4 — #1041 ──────────────────┐
│ Mesa 4  Carlos  $45.000 ⏳   │ │ platos…              Total $ 45.000     │
│ Mesa 2  Laura   $26.000      │ │ Pagos: [Efectivo ▾] [20.000] [+ medio]  │
└──────────────────────────────┘ │ Suma $45.000 ✔      [Cobrar y cerrar]   │
```

### 4.4 Administrador (PC)

```
┌ Dashboard │ Mesas y QR │ Menú e inventario │ Usuarios ┐
│ Mesas: [N° __][Capacidad __][Crear]                    │
│ Mesa 1  libre   [Ver QR]   Mesa 4  ocupada [Ver QR]    │
```

## 5. Inventario de pantallas del prompt §8 y cobertura

| Pantalla requerida | Dónde se diseña | En la demo |
|---|---|---|
| Admin: Dashboard | Vista Dashboard | ✔ |
| Admin: Usuarios y roles | "Usuarios y permisos" | ✔ (solo lectura de matriz) |
| Admin: Menú / Categorías / Productos / Inventario | "Menú e inventario" | ◐ (lista con stock; sin formularios de edición) |
| Admin: Movimientos de inventario | Dentro de "Menú e inventario" | ◐ (descuentos de venta visibles) |
| Admin: Mesas | "Mesas y QR" | ✔ |
| Admin: Generar/administrar QR | Modal QR | ✔ (QR **ilustrativo**, no escaneable) |
| Admin: Reportes | Vista propuesta (ventas, productos, medios, tiempos cocina) | ✘ solo diseñada en texto |
| Admin: Medios de pago | Vista propuesta | ✘ (lista fija en la demo) |
| Admin: Caja / Arqueo / Historial | Reutiliza vistas del cajero en modo consulta | ✘ |
| Mesero: Dashboard, mesas, QR, cuenta, selección, comanda, observaciones, seguimiento, notificaciones, consumo | Pestañas Mesas · Cuenta · Listos | ✔ |
| Cocina: tablero, detalle, pendientes/en prep./listos, historial | Tablero con filtros + Historial | ✔ (el "detalle" es el propio ticket) |
| Cajero: dashboard, cuentas por cobrar, detalle, pago (caja, movimientos, arqueo e historial pasaron al administrador en la Fase 7) | Cobros | ✔ (sin comprobante impreso) |

`✘` = solo texto/wireframe, **no** hay pantalla funcional en la demo. Se declara en `09`.

## 6. Diseño de la alerta (prioridad)

| Canal | Comportamiento | Fallback |
|---|---|---|
| Visual | Banner verde fijo + pulso del panel + campana con contador | Siempre disponible |
| Sonoro | Dos tonos (880 Hz / 1175 Hz) con Web Audio, sin archivos | Requiere gesto previo ("Activar sonido"); si está bloqueado se muestra "🔇 Sonido desactivado" |
| Vibración | `navigator.vibrate([200,100,200])` | iOS Safari no la soporta; se muestra "Vibración no disponible" y los otros canales siguen |
| Persistencia | El banner no desaparece hasta "Entendido"; la pestaña "Listos" se deriva del estado del plato | — |
| App cerrada | **No garantizado** en MVP: alertas dentro de la aplicación únicamente. Web Push es fase posterior (DP-14) y depende de permisos del navegador y del sistema | — |

Resumen de comanda completa: banner azul "Comanda 1 de Mesa 4 completa" cuando todos sus platos activos (≥2) están listos/entregados. Forma parte del frontend del mesero y se implementa en T8b, Unidad 1 (aprobado 2026-12-05).

## 7. Estados de interacción

Cada componente define: reposo, hover/focus (anillo 3 px), activo, deshabilitado (con motivo en tooltip), cargando (spinner y bloqueo de doble envío), error (mensaje con causa y acción) y vacío (texto guía). Errores de concurrencia (`409`) siempre muestran la causa en lenguaje claro: "Esta mesa la atiende Laura", "La cuenta cambió, revisa el detalle".

## 8. Responsive

| Ancho | Comportamiento |
|---|---|
| ≤ 480 px (móvil, mesero) | Una columna, barra inferior, botones a ancho completo |
| 481–1024 px (tablet, cocina) | Tickets en 2–3 columnas, texto aumentado |
| > 1024 px (PC, admin/caja) | Barra superior/lateral, tablas completas, panel de detalle a la derecha |

La demo implementa estos puntos de quiebre y una **vista dividida** para ver dos roles a la vez (útil para ver la alerta en vivo).

## 9. Accesibilidad mínima

Contraste AA, foco visible, estados con texto además de color, objetivos táctiles ≥ 44 px, `aria-live="polite"` en el banner de alerta.
