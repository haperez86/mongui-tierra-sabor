# 10 — Rediseño visual: propuestas (pendiente de elección)

> Rama: `design/visual-redesign`. La demo `demo/restaurante-demo.html` se reemplazó por la versión con diseño claro de la marca, ajustes de flujo, administración y QR imprimibles (ver `docs/11`). Los conceptos de este documento siguen pendientes de elección del dueño.
> Lienzo de diseño (Claude Design, privado): https://claude.ai/artifact/RPcSuuE7kHHuq93WBkUPKp

## Requisito añadido
El diseño debe ser **responsivo y adaptable a una aplicación móvil** en los cuatro roles (no solo el mesero): escritorio, tablet y móvil; barra inferior en móvil, zonas seguras, objetivos táctiles ≥ 44 px, nada que dependa de hover, instalable como PWA o empaquetable.

## Conceptos
| | Idea | Pantallas en el lienzo |
|---|---|---|
| **A · Brasa** (recomendado) | Editorial cálido: crema, tinta, un acento brasa; Fraunces + Inter; plano de sala; cocina en modo oscuro | Admin, Mesero (mesas, pedido, alerta), Cocina, Cajero, y variantes adaptables (admin móvil, cocina tablet, cajero móvil) |
| **B · Pase** | Sala de control oscura: Space Grotesk + JetBrains Mono, verde lima de señal; flujo de platos y cola por urgencia | Admin, Mesero (alerta), Cocina |
| **C · Plaza** | Bento claro con color por rol; Sora; cocina en columnas; alerta como hoja inferior | Admin, Mesero (alerta), Cocina |

Solo A tiene los cuatro roles y las variantes adaptables; B y C muestran tres pantallas representativas cada uno.

## Recomendación y compromiso
Se recomienda **A** por tono comercial y elegante, y porque un único sistema de tokens cubre sala (claro) y cocina (oscuro). Contra: es el menos "tecnológico"; B es el mejor para cocina de alto volumen; C es el más amigable pero el menos sobrio para administración.

## Estado de verificación
- Las pantallas son maquetas con datos de ejemplo; no se verificó su render visualmente tras publicarlas.
- El recorrido navegable de A usa enlaces entre pantallas (Mesas → Pedido → Cocina → Alerta); no ejecuta lógica.
