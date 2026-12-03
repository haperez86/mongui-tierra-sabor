# 15 · Informe de pruebas de la paridad funcional

Resultado de verificar la demo (`demo/restaurante-demo.html`) después de aplicar el plan de `docs/14`. Los estados funcionales por fila están en `docs/13` (columna «Monguí después»).

## 1. Resumen

| Verificación | Resultado |
|---|---|
| Autoprueba (`?selftest=1`, Chrome headless) | **92 casos, 92 correctos, 0 fallidos** |
| Pruebas de mutación (se rompe una regla a propósito y se exige que la autoprueba falle) | **74 de 74 detectadas** |
| Guardia de renderizado (todas las pantallas de los 4 roles, sin `undefined`, `NaN` ni `[object]`) | Correcta |
| Guardia de acciones (todo `data-act` tiene manejador) | Correcta |
| Guardia de navegación (ninguna pantalla del menú cae en otra) | Correcta (nueva en U7) |
| Revisión visual en escritorio (1280 px) y móvil (390 px) | Hecha para las pantallas nuevas o cambiadas |
| La Cava modificada | No. Solo lectura |

## 2. Resultado por unidad

| Unidad | Commit | Casos acumulados | Mutaciones detectadas |
|---|---|---:|---:|
| U1 Inventario completo | `5a115f7` | 52 | 12 de 12 |
| U2 Menú y categorías | `ca98b07` | 57 | 5 de 5 |
| U3a Pagos y comprobante | `81a733a` | 61 | 6 de 6 |
| U3b Caja, arqueo e historial | `ffd6234`, `7722014` | 69 | 20 de 20 (U3 completa) |
| U4 Resumen e informes reales | `912140c` | 76 | 10 de 10 |
| U5 Usuarios y permisos | `83dd3ae` | 78 | 4 de 4 |
| U6 Pedidos y cocina | `efbe13b` | 86 | 14 de 14 |
| U7 Regresiones y trazabilidad | `8fde595` | 92 | 9 de 9 |

La corrida final de las 74 mutaciones se hizo sobre el archivo definitivo, no sumando resultados parciales.

## 3. Protecciones contra regresiones (S9)

| Protección | Prueba que la fija |
|---|---|
| Idempotencia al crear comandas | Reintentar tres veces la misma llave deja un plato, un movimiento y un descuento |
| Doble envío | La misma llave devuelve la comanda original marcada como repetida |
| Envío rechazado sin rastro | Sin stock, sin conexión o cuenta en caja: no queda plato, ni versión nueva, ni movimiento |
| Cobro frente a pedidos nuevos | Un pedido entre la apertura del cobro y su confirmación produce `STALE_ACCOUNT`; no se crea comprobante; no se cobra dos veces; una cuenta cobrada no recibe platos |
| Versión de la cuenta | Cambia al agregar o cancelar; no cambia con estados de cocina |
| Movimientos de inventario sin duplicación | Un movimiento por venta; cadena continua (`anterior + cantidad = nueva`) por producto |
| Notificaciones sin duplicados | Una por plato listo; repetir el estado o entregar dos veces se rechaza; reenviar un aviso no crea otra |
| Trazabilidad | Cada movimiento nuevo lleva usuario, hora, origen y referencia «Mesa N · Comanda M»; las cancelaciones guardan motivo y responsable; el comprobante guarda cajero y turno |

## 4. Hallazgos durante la ejecución

- **Pantalla huérfana.** «Pedidos» del administrador estaba en el menú, pero abría el Resumen. Se construyó la pantalla real y se agregó la guardia de navegación para que no vuelva a pasar (`docs/13`, C6).
- **Texto de aviso.** En Cocina decía «Aviso recibido por el Laura»; ahora dice «por Laura».
- **Falso positivo de la guardia.** El texto «NaN» aparecía dentro de una imagen en base64; la guardia ahora ignora los `data:`.
- **Cambios que rompieron pruebas viejas, a propósito:** la referencia de venta pasó a «Mesa N · Comanda M»; Nequi, Daviplata y transferencia exigen referencia; el CSV usa «;» con BOM; el mesero debe escribir un motivo al cancelar. Las pruebas se actualizaron para reflejar la regla nueva.

## 5. Revisión visual

Se revisaron escritorio y móvil (iframe de 390 px) en: inventario, menú, medios de pago, comprobante, caja, historial de caja, Resumen, informes, roles y permisos, Pedidos (en curso e historial), Cocina (alerta de comanda nueva, impresión, reenviar aviso) y Mesas (activar y desactivar). Se corrigieron: pestañas activas duplicadas, acciones de inventario apiladas, filas del menú en móvil, KPI que partía el texto, fechas ISO en informes, botón de imprimir que apretaba el texto de la comanda y filas de Pedidos que desbordaban en móvil.

## 6. Lo que NO se probó o no se hizo

- **Impresión real.** Se verifica el HTML de comprobantes y comandas (contenido y escape de HTML), pero no se abrió el diálogo de impresión ni se probó en una impresora térmica.
- **Otros navegadores.** Solo Chrome. No se probó Safari, Firefox ni un teléfono físico; el móvil se simuló con un ancho de 390 px.
- **Rendimiento y datos reales.** La demo usa datos simulados; no se midió con volumen.
- **B7 (vigencia del pase de mesa).** No se implementó: queda en el contrato (`docs/06`) hasta que el dueño lo pida.
- **Lotes y vencimientos.** Excluidos por decisión del dueño (`docs/13` §4.2).
- **Capturas adjuntas.** Las dos capturas que mencionaba la solicitud no llegaron; se reemplazaron por inspección directa del código.

## 7. Cómo repetir las pruebas

1. Abrir `demo/restaurante-demo.html?selftest=1` en Chrome; el título de la pestaña muestra «SELFTEST 92 PASS 0 FAIL» y el cuerpo lista cada caso.
2. Sin interfaz: `chrome --headless=new --virtual-time-budget=20000 --dump-dom "file:///…/restaurante-demo.html?selftest=1"` y leer el `<title>`.
3. Las mutaciones se ejecutan sobre una copia del HTML cambiando una regla y exigiendo que el título deje de decir «0 FAIL». Los scripts viven en el directorio de trabajo de la sesión, no en el repositorio.
