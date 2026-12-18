# Rediseño de /cobros (cajero)
Objetivo: separar "Por cobrar" e "Historial", ticket compacto con total y "Cobrar" siempre visibles, pago con botones grandes y cambio automático, historial sin tablas apretadas, encabezado que no tape contenido. Rama `feat/cobros-rediseno` (base `feat/opciones-producto`, PR #4 sin fusionar). Runner: `npx ng test --watch=false`, `ng build`; navegador a 360/414/768/1280/1440.

## Specs
- **S1** "Separar en dos pestañas dentro de Cobros: \"Por cobrar\" (abre por defecto): cuentas abiertas, priorizando las que tienen \"Cuenta solicitada\", con contador en la pestaña. \"Historial\": cobros realizados con los indicadores del día."
- **S2** Por cobrar: tarjetas (mesa grande, #pedido, mesero, tiempo, total; "Cuenta solicitada" destacada); ticket a la derecha en escritorio, pantalla completa en móvil. Ticket: encabezado compacto; cada producto en UNA línea "2 × Ajiaco" con su opción debajo y el subtotal a la derecha; sin estados de cocina; comandas agrupables sin ruido. "Pie fijo (sticky) siempre visible: TOTAL grande y botón principal \"Cobrar\"."
- **S3** Al tocar Cobrar: medio de pago con botones grandes (los que existan), en efectivo valor recibido con botones rápidos (exacto, $50.000, $100.000…) y cambio en grande; pago mixto si ya se soporta; confirmar y volver a la lista. El cálculo del cambio y el registro del pago siguen funcionando igual.
- **S4** Historial: indicadores en franja compacta (total recaudado, número de cobros, ticket promedio, total por medio de pago); tabla en escritorio con `white-space: nowrap` en fecha, ticket y mesa, "Recibido / Cambio" en línea secundaria o en el detalle, acciones siempre visibles en la fila; tarjetas en móvil; filtro por fecha y buscador por mesa o ticket.
- **S5** Layout: el encabezado fijo no tapa contenido; cada panel con su propio scroll; barra lateral más estrecha o colapsable en escritorio; misma paleta, tipografías y componentes.
- **S6** Verificación a 360, 414, 768, 1280 y 1440 px con varias comandas y opciones: total y "Cobrar" visibles sin scroll; PR sin fusionar con capturas antes/después.

## Tasks
- [ ] T1 S1–S5 Rediseño frontend (payments/**, shell) — delegado (context backstop)
- [ ] T2 S6 Verificación en navegador, capturas y PR

## Log
- L1 (2026-12-18) Solicitud original: rediseño de /cobros (ver S1–S6).
