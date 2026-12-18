# UX por perfil, escáner QR y decimales en inventario
Objetivo: rediseño responsive de mesero (escáner QR), cocina/admin (tablero Kanban), cajero (cuentas + ticket digital) y cantidades decimales en inventario. Rama `feat/ux-roles-qr-decimales`. Entrega: `ask-on-risk`, sin push. Runner: frontend `npx ng test --watch=false`; backend `./mvnw` (un solo verify a la vez, esquema compartido).

## Specs
- **S1** Mesero: "Al tocar \"Identificar mesa\" se abre la cámara del celular (cámara trasera por defecto) con un visor de escaneo a pantalla completa." Al leer el QR carga la mesa y lleva a la toma de pedido sin pasos extra. QR inválido o mesa inexistente: "mensaje amable" y reintentar. Mesa con pedido abierto: avisar y seguir agregando, sin duplicar. Permiso de cámara negado o sin cámara: instrucciones y elegir la mesa manualmente de una lista. Feedback: vibración, animación y nombre/número de mesa. Botones cerrar y linterna. Admin genera/imprime/descarga QR (ya existe `mesas/hoja-qr`; verificar).
- **S2** Mesero diseño: inicio, escáner, toma de pedido y resumen; categorías fáciles, productos en tarjetas, botones +/− grandes, notas por producto, "un resumen fijo abajo con el total y el botón de enviar a cocina", mesa activa en encabezado fijo.
- **S3** Cocina: "Tablero tipo Kanban con columnas por estado"; usar los estados reales del sistema. Cada estado con color, ícono y texto, igual en toda la app. En cada tarjeta "SOLO la acción siguiente". Deshacer/devolver sin estorbar. Tarjeta: pedido, mesa, tiempo transcurrido (cambia de color si se demora), productos con cantidades, notas destacadas. Entregados ocultos o colapsados. Pantalla grande: columnas; móvil: pestañas con contador, sin scroll horizontal, botones a lo ancho.
- **S4** Admin: los mismos ajustes del tablero "reutilizando los mismos componentes".
- **S5** Cajero: pantalla "Cuentas" con tarjetas grandes: mesa grande, pedido/ticket, mesero, hora de apertura y transcurrido, cantidad de productos y total, estado (abierta, cuenta solicitada, pagada). Buscador y filtros por mesa, pedido o mesero. Detalle "ticket digital" (restaurante, mesa, pedido, fecha y hora, mesero, productos con cantidad, precio unitario y subtotal, total destacado). Botón de pago con confirmación. Rediseñar el encabezado "← Cuentas". Grande: lista izquierda, detalle derecha; móvil: pantallas separadas.
- **S6** Inventario: "al ingresar 6.85 gramos el sistema no lo deja." Aceptar decimales en todas las capas (punto o coma), mínimo 2 decimales (idealmente 3), sin redondeo a entero en API, columna DECIMAL(12,3) con migración que no dañe datos, descuentos por receta/venta sin errores de redondeo, formato consistente ("6,85 g").
- **S7** Transversal: mobile-first (360/768/1024/1440), objetivos táctiles ≥44px, WCAG AA, estado nunca solo por color, estados de carga/vacío/error en español, sin scroll horizontal, tokens de diseño compartidos.
- **S8** Opciones por producto (sabor, marca, tipo): "grupos de opciones" reutilizables en varios productos; grupo con nombre, obligatorio/opcional, una o varias (mínimo y máximo); opción con nombre, precio adicional, orden y disponible/agotado; opción ligada opcionalmente a un ítem de inventario ("vender Gaseosa personal – Manzana descuenta la gaseosa de manzana"; sin inventario propio descuenta el del producto base); el detalle del pedido guarda la opción con nombre y precio del momento. Admin: crear, editar, ordenar y desactivar grupos y opciones, asignarlos a productos, marcar "agotada" con un toque, auto-agotada si el inventario ligado llega a 0. Mesero: bottom sheet en móvil / modal en grande, chips grandes (radio/checkbox), agotadas deshabilitadas con "Agotado", "Agregar" desactivado con aviso de qué falta, precio actualizado, mismo producto varias veces con opciones distintas en líneas propias, resumen con la opción bajo el producto ("Arepa rellena · Ranchera") y editable antes de enviar. Cocina: opción destacada bajo el producto. Cajero/ticket: producto con su opción y precio adicional. Ejemplos: "Gaseosa personal 350ml → Sabor (obligatorio, una opción): Coca-Cola, Manzana, Naranja, Uva, Colombiana"; "Cerveza → Marca: Águila, Poker, Club Colombia"; "Arepa rellena → Tipo: Ranchera, De la casa" (solo entorno de pruebas o semilla opcional). Contrato compartido: `frontend/src/app/shared/options/option.model.ts`.

## Tasks
- [ ] T1 S1,S2 Mesero + QR (frontend `tables/`, `accounts/`) — delegado
- [ ] T2 S3,S4,S7 Cocina + admin tablero (frontend `kitchen/`, `orders/`, tokens) — delegado
- [ ] T3 S5 Cajero (frontend `payments/`) — delegado
- [ ] T4 S6 Inventario decimales (full-stack + migración V19) — delegado
- [ ] T5 S8 Backend opciones (V20, menu/accounts/inventory/payments) — delegado
- [ ] T6 S8 Admin: grupos de opciones + asignación en producto — delegado
- [ ] T7 S8 Mesero: hoja de opciones, carrito, resumen — delegado
- [ ] T8 S8 Cocina/pedidos/cajero: mostrar opciones — delegado

Ruta: delegado (Writer trigger a: cuatro unidades independientes, superficies disjuntas, varios minutos cada una).

## Log
- L1 (2026-12-18) Solicitud original del usuario: ver S1–S7 (prompt completo sobre UX/UI por perfil, QR e inventario decimal).
