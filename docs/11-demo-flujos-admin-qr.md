# 11 — Demo con ajustes de flujo, administración y QR imprimibles

> Rama: `design/visual-redesign`. Archivo: `demo/restaurante-demo.html` (un solo archivo, sin backend, datos simulados).
> Base: la demo visual de "Monguí Tierra y Sabor" entregada por el dueño, auditada contra `docs/04` y ajustada. Referencia de administración: La Cava (solo lectura).

## 1. Qué cambió respecto a la demo visual de entrada

Auditoría contra `docs/04-flujos-roles-permisos.md` y correcciones aplicadas:

| Regla | Ajuste |
|---|---|
| Estados de cuenta OPEN / PAYMENT_REQUESTED / CLOSED con `version` | La versión sube solo con cambios que afectan el valor (agregar o cancelar plato), no con el estado de cocina |
| Estados por plato PENDING → IN_PREPARATION → READY → DELIVERED (+CANCELLED) | Una bebida ya entregada no se puede cancelar |
| Alerta READY cocina → mesero (CREATED / RECEIVED / ATTENDED) | Alerta destacada con mesa, plato y observación; sonido y vibración si el dispositivo los soporta |
| RP-01 | El mesero solo ve sus cuentas y los valores de las suyas |
| RP-06 | Cobrar con platos sin entregar pide confirmación explícita |
| DP-04 | El administrador cancela platos después de PENDING |
| `TABLE_OCCUPIED` | Muestra el nombre del responsable |
| Pago | Varios medios, suma validada, medios desactivados no se aceptan, `STALE_ACCOUNT` si la cuenta cambió |
| Táctil | Objetivos de 44 px, navegación inferior desplazable en móvil |

## 2. Flujo del administrador (inspirado en La Cava)

| Pantalla | Qué permite |
|---|---|
| Resumen | Indicadores del día y alertas de inventario bajo |
| **Mesas y QR** | Estado del salón, **Ver QR**, **Imprimir**, **Regenerar**, **Imprimir QR de todas**, nueva mesa |
| Cuentas | Todas las cuentas; cancelar platos |
| Pedidos | Pestañas por estado y búsqueda |
| Menú | Filtros por categoría y disponibilidad, activar o desactivar, nuevo producto |
| Inventario | **Por cantidad, sin lotes ni vencimiento** (decisión del dueño). Productos con búsqueda y filtros por categoría y estado; *Registrar movimiento*: **entrada** (motivo obligatorio), **salida** (tipo de salida + observación + no supera la existencia) y **ajuste por conteo**; *Tipos de salida* administrables; *Editar* stock mínimo, unidad, presentación, costo y proveedor; pestaña **Movimientos** con existencia anterior/nueva, usuario, origen, filtros (tipo, texto, fechas) y CSV. Detalle en `docs/12` |
| Medios de pago | Activar o desactivar |
| Caja | Apertura, arqueo |
| Informes | Exportación CSV |
| Usuarios | Crear, activar o desactivar (no a uno mismo), restablecer contraseña |

## 3. QR de mesas imprimibles

- Contenido del código: `MONGUI:MESA:<n>:<token>`, más un **PIN de respaldo de 4 dígitos** por mesa.
- El PIN se bloquea tras **5 intentos fallidos**. **Regenerar** crea un token nuevo, libera el bloqueo e invalida el código anterior: hay que reimprimir esa mesa.
- Hoja A4 con **6 tarjetas por página** (2 columnas × 3 filas, 86 mm de alto): logo, "Mesa N", QR de 44 mm, PIN y leyenda. Línea punteada para recortar.
- Generación con la librería MIT `qrcode` 1.5.4 incluida en el archivo (la misma que usa La Cava). Impresión mediante un iframe oculto, sin abrir otra pestaña.

## 4. Verificación

- `demo/restaurante-demo.html?selftest=1` → **48 PASS · 0 FAIL** (Chrome headless), incluidos formato de QR, bloqueo de PIN, hoja imprimible, reglas de usuarios, producto inactivo, estados de pedidos, CSV, generación real del SVG del QR y las reglas de inventario (entrada, salida, ajuste, tipos de salida, datos del producto, historial, filtros y CSV). 8 mutaciones sobre el inventario fueron detectadas, cada una por una prueba.
- Revisión visual por captura de Mesas y QR, Usuarios, la hoja A4 (2 páginas con 8 mesas) y el Inventario en escritorio y a 390 px de ancho.
- Esta autoprueba reemplaza a la batería de la demo anterior (`docs/09`, EV-1: 48 comprobaciones de otra demo); coincide el número, no las pruebas.

## 5. Límites conocidos

- **No probado**: lectura del QR con un celular (no había decodificador), el diálogo de impresión real y el diseño móvil de las páginas de administración **salvo Inventario** (Usuarios, Pedidos, Menú, Mesas y QR no se revisaron a 390 px).
- Las **fotos de platos son de terceros**, solo para maqueta privada. No usar en producción sin licencia o fotos propias.
- El PIN y el token se guardan en el estado de la demo; en el sistema real el token se firma en el servidor (`docs/06`).
- Los 25 puntos de `docs/08` siguen pendientes de aprobación del dueño.
