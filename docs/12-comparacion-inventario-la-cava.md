# 12 — Comparación del inventario: La Cava vs. demo del restaurante

> Fecha: 2026-12-02. Solo lectura sobre `la-cava-app` (rama `docs/manual-usuario`, commit `fa45562`) y sobre `demo/restaurante-demo.html`.
> Fuentes de La Cava: `backend/.../inventory/**`, `V3`, `V9`, `V13` (migraciones), `frontend/.../features/inventory/**`, `menu/menu-page.*`, `menu/product-form.*`, `docs/09-contexto-inventario-fase1-continuacion.md` (D70–D75).
> No se probó el sitio desplegado (`lacava.innovaql.com`); este informe compara el **código del repositorio**.

## 0. Actualización (2026-12-02): decisión del dueño y estado de la demo

El dueño decidió que **el restaurante no necesita vencimiento: basta una cantidad por producto**. Por tanto **B1 y B3 (lotes, FEFO, vencimiento, temporada, dar de baja vencidos) quedan fuera de alcance** y no se implementan.

La demo (`demo/restaurante-demo.html`) ya adopta el resto: **A1–A8** (entrada, salida con tipo, ajuste por conteo, tipos de salida administrables, historial estructurado con filtros, CSV completo, datos de compra y stock mínimo por producto) y la corrección **C1** (umbral `≤`). **Pendientes**: B4 (administración de categorías) y el detalle del producto con sus movimientos (A7 se cubre en la pestaña Movimientos filtrando por producto, no como ventana propia). B2 (qué productos se controlan) sigue siendo decisión del dueño.

Reglas propias de la demo, no tomadas de La Cava: un tipo de salida **con movimientos no se elimina, solo se desactiva**; el ajuste **sin diferencia** se rechaza; "Entradas" y "Salidas" del historial se cuentan por **signo** de la cantidad (la devolución por cancelación cuenta como entrada).

## 1. Resumen

El inventario de La Cava es un módulo completo con **lotes con vencimiento consumidos por FEFO, kardex inmutable, tipos de salida administrables y ajuste por conteo físico**. El de la demo es un **contador simple por producto** con un botón fijo de "+10 reposición" y un registro de texto. Coinciden en lo visible a primera vista (4 tarjetas, pestañas Productos/Movimientos, solo el administrador, exportar CSV), pero casi todo lo operativo falta en la demo.

Las diferencias son de tres clases, que conviene no mezclar:

| Clase | Qué significa | Cuántas |
|---|---|---|
| **A. Brecha frente a nuestra propia especificación** | `docs/02` (M3, RN-09/10) y `docs/07` (E2-1..3) ya prometen entradas, salidas, ajustes e historial; la demo no los trae (ya declarado en `docs/09` C-11) | 8 |
| **B. Diferencia de dominio** | La Cava es una cava con producto perecedero y temporadas; el restaurante vende platos preparados | 4 |
| **C. Error o inconsistencia de la demo** | Comportamiento que contradice la regla o a La Cava | 2 |

## 2. Diferencias, una por una

### A. Brechas de la demo frente a nuestra especificación (y a La Cava)

| # | Tema | La Cava | Demo del restaurante |
|---|---|---|---|
| A1 | **Entrada de inventario** | Formulario: producto, cantidad > 0, **vence el** (≥ hoy), temporada (opcional), **motivo obligatorio** (≤ 140). Crea un lote y su movimiento `LOT_IN` en una transacción | Botón fijo "+10 reposición": sin cantidad elegible, sin motivo, sin vencimiento |
| A2 | **Salida manual** | Producto, **tipo de salida** activo, cantidad ≤ vigente, **observación obligatoria** (≤ 140). Descuenta por FEFO | No existe |
| A3 | **Tipos de salida administrables** | CRUD: crear, renombrar, activar/desactivar, eliminar; nombre único sin distinguir mayúsculas. Base: Merma, Producto dañado, Consumo interno, Ajuste | No existe |
| A4 | **Ajuste por conteo físico** | Se captura la existencia real contada + motivo. Si sobra, pide el vencimiento del sobrante y crea un lote; si falta, consume por FEFO | No existe |
| A5 | **Historial de movimientos** | Tarjetas (entradas, salidas, ajustes, total), búsqueda por producto/motivo/usuario, filtro por tipo, rango de fechas (valida desde ≤ hasta), paginado. Columnas: fecha y hora, producto, tipo, cantidad, **existencia anterior**, **existencia nueva**, origen, motivo/referencia, usuario | Una lista de texto (`Venta: X ×2 (Mesa 4)`, `Reposición: X +10`): sin tipo, sin usuario, sin existencia anterior/nueva, sin filtros |
| A6 | **CSV de movimientos** | Columnas: Fecha, Producto, Lote, Tipo, Tipo de salida, Cantidad, Nota, Pedido, Usuario; por período | Dos columnas: Fecha, Detalle |
| A7 | **Detalle de producto** | Ventana con sus lotes (estado, cantidades, vencimiento) y sus movimientos recientes | No existe |
| A8 | **Datos del producto para inventario** | Unidad de control (Unidad, Paquete, Gramo, Kilogramo, Mililitro, Litro, Botella), presentación de compra, **costo de compra (COP)**, lugar de compra/proveedor, **stock mínimo propio**, descripción, ícono | Solo nombre, precio, tipo y existencias iniciales. El mínimo es **10 fijo para todos** (`p.min||10`) |

### B. Diferencias de dominio (decisión del dueño, no defecto)

| # | Tema | La Cava | Demo del restaurante |
|---|---|---|---|
| B1 | **Modelo de existencias** | **Lotes**: cada entrada es un `stock_lot` con cantidad recibida/disponible, vencimiento y temporada; consumo **FEFO** (vence antes, sale antes) con bloqueo `FOR UPDATE` y versión optimista | **Un número** por producto (`stock`). `docs/03` también define un solo `quantity_on_hand` |
| B2 | **Qué productos se controlan** | **Todos** los productos vendibles del menú (D72) | Solo los de venta directa con control (`kind=DIRECT`, `track_stock`): las 3 bebidas. Los platos de cocina no tienen existencia (RC-01, DP-08 en `docs/08`) |
| B3 | **Vencimiento y temporada** | Estados de lote Vigente / Vence pronto (≤ 3 días) / Vencido / Consumido; estado de producto con **Fuera de temporada** y **Por vencer**; "Dar de baja vencidos" (movimiento `EXPIRED_WRITE_OFF` por lote) | No hay vencimiento ni temporada |
| B4 | **Categorías** | Pestaña propia: crear, editar, activar/desactivar, eliminar, con descripción | La categoría se fija sola según el tipo (Platos típicos / Bebidas); no hay administración |

### C. Errores o inconsistencias de la demo

| # | Qué pasa | Evidencia | Efecto |
|---|---|---|---|
| C1 | **Umbral de "Stock bajo"** distinto. La Cava: `0 < existencia ≤ mínimo`. Demo: `existencia < mínimo` (estricto) | La Cava `InventoryState.of`: `available <= minStock`. Demo: `p.stock<(p.min\|\|10)` | Con existencia = mínimo, La Cava dice "Stock bajo" y la demo "Disponible"; las tarjetas y el CSV divergen |
| C2 | **Código de devolución sin movimiento** (corregido). *Corrección a la primera versión de este informe:* no era observable, porque las bebidas de venta directa nacen **entregadas** y la demo no permite cancelar un plato entregado | Demo: `cancelItem` sumaba `p.stock+=i.qty` sin movimiento. La Cava: `ORDER_CANCEL_RETURN`. Nuestra `docs/06`: `SALE_REVERSAL` | Hoy la devolución escribe `SALE_REVERSAL`, pero **la demo no ofrece forma de anular la venta de una bebida** (ver decisión 5). El caso se prueba forzando el estado del plato |

## 3. Lo que sí coincide

- Solo el **administrador** accede al inventario (ambos).
- Las **4 tarjetas**: Productos registrados, Existencias disponibles, Stock bajo, Agotados; la fórmula de "disponibles" es la misma (`registrados − bajo − agotados`).
- El pedido **descuenta al enviar, todo o nada**: si falta stock en cualquier línea, se rechaza la comanda completa (La Cava: 422 sin guardar nada; demo: `NO_STOCK`).
- Cancelar **repone** el stock (en La Cava, al lote exacto del que salió, aunque ya esté vencido).
- Productos retirados no se pueden pedir.

## 4. Qué haría falta para parecerse a La Cava

Orden sugerido, de menor a mayor esfuerzo:

1. **Corregir C1 y C2** (umbral `≤` y movimiento al cancelar). Cambio pequeño.
2. **Reemplazar el registro de texto por movimientos estructurados** (tipo, cantidad con signo, existencia anterior/nueva, usuario, motivo, referencia a la cuenta) con filtros y CSV completo (A5, A6). Es la base de todo lo demás.
3. **Formularios de Entrada, Salida y Ajuste con motivo obligatorio** y **tipos de salida administrables** (A1–A4). Esto cumple lo que ya prometen `docs/02` y `docs/07` (E2-1).
4. **Datos del producto**: stock mínimo propio, unidad, costo, proveedor, edición de categorías (A8, B4).
5. **Lotes con vencimiento/FEFO** (B1, B3): solo si el dueño confirma que el restaurante necesita controlar vencimientos de bebidas. Es el cambio más grande y cambia el modelo de datos de `docs/03`.

## 5. Decisiones que necesita el dueño

1. ¿El restaurante necesita **lotes con vencimiento** (FEFO) para las bebidas, o basta una **cantidad por producto**? (B1, B3)
2. ¿Se controlan **solo las bebidas** o también otros productos como arepas o acompañamientos? (B2; relacionado con DP-08)
3. ¿Se quiere **costo de compra y proveedor** por producto para reportes de margen? (A8)
4. ¿Los **tipos de salida** de La Cava (Merma, Producto dañado, Consumo interno) sirven tal cual o el restaurante usa otros? (A3; la demo parte de esos tres)
5. Si el mesero se equivoca al vender una bebida, ¿quién puede anular la venta y devolver el stock? Hoy nadie (RN-10 solo cubre platos `PENDING`; DP-04).

## 6. Límites de esta comparación

- Se revisó código y documentación de La Cava; no se ejecutó la aplicación ni se verificó el sitio desplegado.
- La pantalla de inventario de La Cava está descrita en su `docs/09` como trabajo de la "Fase 1" en evolución; el código leído corresponde a la rama indicada arriba.
- La demo del restaurante usa datos simulados en un solo archivo: no tiene transacciones, concurrencia ni persistencia, por lo que esos aspectos de La Cava (bloqueos, `@Version`, migraciones) no tienen equivalente directo y no se cuentan como brecha.
