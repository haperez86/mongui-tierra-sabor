# 14 · Plan de paridad funcional

> Plan de ajuste de la demo `demo/restaurante-demo.html` a partir de la matriz de `docs/13-comparativo-funcional-la-cava-mongui.md`. Los identificadores (A1, E10, G3…) remiten a las filas de esa matriz.

## 1. Principios

- **Se adapta, no se copia.** Cada unidad reutiliza la experiencia funcional de La Cava, con la identidad visual de Monguí (crema, terracota, café, verde oliva, amarillo maíz) y las reglas aprobadas.
- **Nada decorativo.** Cada pantalla nueva opera con datos simulados: valida, guarda en el estado de la demo, deja historial y se refleja en el resto de la demo.
- **Sin backend, sin despliegue, sin tocar La Cava, sin tocar `main`, sin push.** Rama `design/paridad-funcional-la-cava`.
- **Una unidad = un commit** (comportamiento, pruebas y documentación juntos). Mensajes en formato conventional commits.
- **Cada regla nueva lleva su prueba** en la autoprueba (`?selftest=1`) y se verifica con pruebas de mutación las reglas críticas (dinero, cierre, stock).
- **Responsive:** cada pantalla se revisa en escritorio y en 390 px.

## 2. Unidades de trabajo

El orden pone primero lo que más pide el dueño (inventario, S7) y lo que más dinero y trazabilidad mueve (caja).

| Unidad | Contenido | Filas de la matriz | Pruebas principales |
|---|---|---|---|
| **U1 · Inventario completo** | Tabla en escritorio y tarjetas en móvil; pestaña Categorías; "Retirar de la carta" en la fila; "Ver movimientos" por producto; referencia "Mesa N · Comanda M" en movimientos; aviso de alcance (sin recetas) | E2, E8, E10, E11, E12, E13 | el atajo filtra el historial; retirar desde Inventario oculta el producto en la carta |
| **U2 · Menú y categorías** | Categorías: crear, editar, activar/desactivar, no borrar si tienen productos; editar producto; nombre único sin distinguir mayúsculas; estados con motivo; orden por nombre o precio | D1, D2, D3, D4, D6, D7 | nombre duplicado rechazado; categoría con productos no se borra; precio editado se refleja en cuentas nuevas y no en las ya enviadas |
| **U3 · Caja, arqueo e historial** | Referencia de pago digital y código de aprobación; efectivo recibido y vuelto; entradas y salidas de caja con concepto; cierre de caja con conteo vigente (`COUNT_STALE`), reportado por medio y confirmación de cuentas abiertas; conteo por denominaciones con resultado Exacto/Faltante/Sobrante y observaciones; historial de turnos y movimientos; imprimir comprobante | F4–F7, F9, G3, G5–G7, G9, H1–H5 | una salida no supera el efectivo esperado; no se cierra sin conteo; un cobro posterior invalida el conteo; el cierre con cuentas abiertas exige confirmar cantidad y total; el vuelto se calcula solo en efectivo |
| **U4 · Resumen e informes reales** | Resumen con Por cobrar, nº de comprobantes, actividad reciente y producto más vendido; alertas de inventario con enlace filtrado; informe por mes o rango (máximo 366 días) con Pedidos, Consumo, Recaudado y Saldo por cobrar; top de productos; medios de pago; detalle de cuentas con reimpresión; CSV con `;` y más columnas; CSV de caja por turno | A1, A4–A8, F8, H6, J1–J8, E9 | las cifras salen de los comprobantes (no de constantes); un rango mayor a 366 días se rechaza; el CSV usa `;` y BOM |
| **U5 · Usuarios y permisos** | Validación de usuario (3–30) y nombre (≤80); pantalla "Roles y permisos" (consulta) con la matriz por rol, generada desde la misma tabla que arma la navegación | I5, I8 | la matriz coincide con la navegación real de cada rol |
| **U6 · Pedidos y cocina** | Alerta de comanda nueva en Cocina; "Reenviar aviso"; comanda imprimible; cantidad 1–999; observación ≤140; motivo de cancelación obligatorio; historial con rango de fechas y "ver más"; activar o desactivar mesa | B2, C1, C2, C4, C6, C12, C13, C15 | observación larga rechazada; cancelar sin motivo rechazado; el aviso reenviado no duplica la notificación |
| **U7 · Regresiones y trazabilidad** | Pruebas que fijan las protecciones de `docs/13` §7: no duplicar movimientos de inventario, notificaciones sin duplicados, concurrencia cobro vs. pedido; simulación opcional de la vigencia del pase de mesa | E14, B7 | las del propio ítem |

Tamaño estimado: unos 400 renglones de código por unidad, salvo U3 (la más grande), que se divide en dos commits si pasa de ese tope: **U3a** pagos y comprobante, **U3b** cierre, arqueo e historial.

## 3. Orden y dependencias

1. **U1 → U2:** Categorías de Inventario y de Menú comparten el mismo modelo.
2. **U3:** depende de que existan comprobantes con referencia (F4) para poder conciliar por medio (F6).
3. **U4:** necesita los datos de U3 (entradas, salidas, turnos) para el CSV de caja y los medios de pago.
4. **U5, U6:** independientes; pueden ir en cualquier orden después de U2.
5. **U7:** al final, consolida las pruebas de regresión.

## 4. Criterios de aceptación (S12)

- El administrador puede hacer en la demo todas las operaciones de La Cava que aplican a Monguí (las filas ADAPTAR y REUTILIZAR de `docs/13`).
- Ninguna acción visible queda sin función. Se verifica con una prueba que recorre todos los `data-act` del HTML y comprueba que existe su manejador.
- La autoprueba pasa completa (hoy 48 casos); cada unidad agrega los suyos.
- Las reglas críticas sobreviven a las mutaciones (hoy 8 de 8 detectadas; cada unidad aporta mutaciones nuevas).
- Revisión visual en escritorio y 390 px sin desbordes ni texto cortado.
- No se pierde ninguna función que La Cava tenga y aplique, salvo las excluidas con justificación en `docs/13` (lotes, vencimientos, baja de vencidos, cuentas de cliente y Excel).

## 5. Funcionalidades que requieren aprobación del dueño

Se implementan con el criterio indicado en la columna "Propuesta" y quedan marcadas hasta que el dueño confirme.

| # | Tema | Filas | Situación | Propuesta |
|---|---|---|---|---|
| 1 | **Vencimientos y lotes** | E16–E18, A8 | Respuesta ambigua: "no, necesita de vencimiento, basta con la cantidad por producto". Se interpretó como "no necesita" | Mantener inventario por cantidad. Confirmar |
| 2 | **Quién opera la caja** | G8, A10 | `docs/02` M9 decía cajero y administrador; La Cava deja la operación solo al administrador (D52) | **Resuelta en la Fase 7B/7C:** el administrador abre, opera, arquea, cierra y ve el historial; el cajero solo cobra con la caja abierta por el administrador |
| 3 | **Base inicial de caja** | G1 | La Cava exige mayor que 0; la demo acepta 0 | Mantener 0 o más, con aviso si es 0 |
| 4 | **Pago combinado** (varios medios en una cuenta) | F3 | La Cava lo prohíbe (D14, D77); Monguí lo permite y lo implementó | Mantener; no es división de cuenta. Confirmar |
| 5 | **Referencia en Nequi y Daviplata** | F4 | La Cava la exige por supuesto (D77), no por requisito del negocio | **Requisito aprobado, implementado (migración `V13` pendiente de aplicar en PostgreSQL real):** Nequi, Daviplata y transferencia bancaria guardan el número de referencia de la transacción, asociado al método y al valor pagado de esa línea; el efectivo no requiere referencia; la referencia de tarjeta es opcional, si aplica; se conserva el pago combinado con varios métodos (cada línea con su propia referencia). El comprobante de pago (80 mm) se consulta con `GET /accounts/{id}/payment` (solo CASHIER) |
| 6 | **Anular una venta de bebida** | E15 | Una bebida nace entregada; no hay forma de anularla ni de devolver existencia | Definir quién puede anularla y con qué motivo (RN-10, DP-04) |
| 7 | **Resumen para el cajero** | A10, J10 | En La Cava el cajero ve el Resumen; en Monguí no | Resumen reducido (ventas, por cobrar, actividad) y sin alertas de inventario |
| 8 | **Informe en Excel (.xlsx)** | J9 | La Cava lo genera; la demo ofrece CSV | Dejar CSV en la demo; Excel para la implementación real |
| 9 | **Temporada de productos** | D8, E18 | La Cava tiene "disponible hasta"; no se ha pedido para Monguí | No incluir salvo que el dueño lo pida |
| 10 | **Autodesactivación del administrador** | I4 | La Cava la permite si queda otro; Monguí la prohíbe | Mantener la prohibición |
| 11 | **Lista de tipos de salida** | E7 | Se sembraron valores de ejemplo | Confirmar la lista (merma, consumo interno, cortesía…) |
| 12 | **Ventas por mesero, por hora o comparativos** | J11 | Ninguno de los dos los tiene | Nuevo, opcional; no implementar sin pedido |
| 13 | **Vigencia del pase de mesa** | B7 | La Cava lo usa 4 h (D37) | Dejar en el contrato (`docs/06`); simularlo solo si el dueño lo pide |

## 6. Fuera de alcance, con justificación

| Qué | Por qué |
|---|---|
| Cuentas de cliente y ticket secuencial (B9) | Modelo de plazoleta; el restaurante atiende en mesas físicas (regla aprobada) |
| Lotes, FEFO, baja de vencidos (E16–E18) | Decisión del dueño; ver `docs/13` §4.2 |
| Descuento por receta (E20) | Regla aprobada: sin recetas. Cambia el 2026-12-04: recetas en la Fase 4 o posterior (ver `docs/19`) |
| Edición de pedidos (C5) y edición de usuarios (I6) | Ninguno de los dos sistemas la tiene; la corrección de un pedido es cancelar y reenviar |
| Bloqueo de login e inicio de sesión (I9) | Es una regla de backend; la demo cambia de perfil sin autenticar. Queda en `docs/06` |
| Actualización en vivo por SSE (A11) | La demo no tiene servidor; la actualización se simula al ejecutar cada acción |

## 7. Entregables

| # | Entregable | Dónde |
|---|---|---|
| 1 | Comparativo funcional | `docs/13-comparativo-funcional-la-cava-mongui.md` |
| 2 | Plan de paridad funcional | este documento |
| 3 | Demo actualizada | `demo/restaurante-demo.html` |
| 4 | Matriz de completas, parciales, ausentes y no aplicables | `docs/13` §2 y §3 (al terminar se agrega la columna "Monguí después") |
| 5 | Informe de pruebas | `docs/15-informe-pruebas-paridad.md` |
| 6 | Funcionalidades que requieren aprobación | §5 de este documento |
