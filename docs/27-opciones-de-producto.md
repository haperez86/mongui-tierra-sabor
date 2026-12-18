# 27. Opciones de producto (sabor, marca, tipo)

Contrato compartido con el frontend: `frontend/src/app/shared/options/option.model.ts`. Migración: `V20__product_options.sql` (solo aditiva).

## 1. Modelo

| Tabla | Para qué |
|---|---|
| `option_group` | Grupo reutilizable: `name`, `required`, `multiple`, `min_select`, `max_select`, `sort_order`, `active`. |
| `option_choice` | Opción: `name`, `extra_price` (COP, ≥ 0), `sort_order`, `available` (agotada a mano), `active`, `inventory_item_id` (opcional), `units_per_sale` (`numeric(14,3)`, por defecto 1). |
| `product_option_group` | Grupos asignados a un producto, en orden. Un grupo se reutiliza en varios productos. |
| `command_item_option` | **Instantánea** de lo elegido en cada plato enviado: nombre del grupo, nombre de la opción y recargo de ese momento (`option_id` informativo, sin FK). |

La migración no toca ninguna tabla ni fila existente: los productos, platos y movimientos actuales siguen funcionando como "sin opciones". Nada se borra: grupos y opciones se **desactivan**.

## 2. Reglas

- **Una sola opción** (`multiple=false`): siempre `minSelect=maxSelect=1` (el backend lo normaliza). `required` decide si hay que elegir; un grupo opcional puede quedar vacío.
- **Varias** (`multiple=true`): `maxSelect ≥ 1` y `0 ≤ minSelect ≤ maxSelect`; si es obligatorio, `minSelect` sube a 1. Cuando el grupo ya tiene opciones activas, `minSelect` no puede superar su número (no se podría cumplir). Un `maxSelect` mayor que las opciones es inofensivo.
- **Asignar a un producto** (`optionGroupIds`, en orden, sin repetir): cada grupo debe existir y estar activo; un grupo **obligatorio** necesita al menos `max(1, minSelect)` opciones activas.
- **`soldOut` (calculado, nunca guardado)** = `!available` **o** (con inventario ligado) el artículo no existe, está inactivo o tiene menos existencias que `unitsPerSale`. Así "si el inventario ligado llega a 0 se marca agotada automáticamente" y **se recupera sola al reponer**; el toque manual solo cambia `available`.
- **Enviar una comanda** (`CommandRequests.Line.optionIds`, opcional): se validan todas las líneas antes de crear nada (todo o nada). Las opciones deben pertenecer a grupos **activos asignados a ese producto**, estar activas, no repetirse, no estar agotadas, y cada grupo debe cumplir su obligatoriedad y su mínimo/máximo. Un grupo sin ninguna opción activa no se puede satisfacer y se ignora.
- **Precio congelado**: `unit_price = precio del producto + suma de recargos`. El nombre y el recargo quedan en `command_item_option`; editar el menú después no cambia el histórico. Dos líneas del mismo producto con opciones distintas son platos distintos.
- La idempotencia (`Idempotency-Key`) no cambia: el cuerpo (con `optionIds`) entra en la comparación.

### Errores (`ProblemDetail.code`)

| Código | HTTP | Cuándo |
|---|---|---|
| `OPTION_REQUIRED` | 422 | Falta elegir en un grupo obligatorio (o menos que su mínimo). Trae `groupId` y `groupName`. |
| `OPTION_INVALID` | 422 | Opción inexistente, de otro producto, inactiva o de un grupo inactivo; repetida; o cantidad fuera de mín/máx. |
| `OPTION_SOLD_OUT` | 409 | La opción está agotada (a mano o por inventario). Trae `optionId` y `optionName`. |

## 3. Inventario

- Una opción ligada a un artículo descuenta **ese** artículo (`unitsPerSale × cantidad` de la línea) **en lugar** del inventario del producto base. Si el plato no tiene ninguna opción con inventario, se descuenta el del producto como siempre (ITEM o receta). *Supuesto:* con varias opciones ligadas se descuentan todas esas y se omite el inventario del producto base; si dos comparten artículo se suman en un solo movimiento (la clave única de V12 admite uno por plato y artículo).
- La reposición al cancelar usa los movimientos `SALE` originales, así que repone **exactamente** lo que se descontó (artículo de la opción incluido).
- **Orden de bloqueos** (igual a `docs/20` §9): cuenta → productos (id ascendente) → artículos **en un solo conjunto en orden ascendente de id**, incluidos los de las opciones.
- **Disponibilidad del menú** (`GET /menu/availability`): además del cálculo de siempre, un producto con un grupo **obligatorio** cuyas opciones están **todas agotadas** queda `available=false` con `reason=OPTION_SOLD_OUT`. Simplificación: no se mira cuántas porciones permite cada opción.

## 4. API

Todo `/option-groups` y `/option-choices` es **solo ADMIN** (reglas en `SecurityConfig` y `@PreAuthorize`). Cada escritura responde con el grupo completo (`OptionGroup`).

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /option-groups[?includeInactive=true]` | | `OptionGroup[]` con `productCount` |
| `POST /option-groups` | `{name, required, multiple, minSelect, maxSelect}` | 201 `OptionGroup` |
| `PUT /option-groups/{id}` | igual | `OptionGroup` |
| `PATCH /option-groups/{id}/active` | `{active}` | `OptionGroup` |
| `PUT /option-groups/order` | `{ids}` | 204 |
| `POST /option-groups/{id}/choices` | `{name, extraPrice, inventoryItemId, unitsPerSale}` | 201 `OptionGroup` |
| `PUT /option-choices/{id}` | igual | `OptionGroup` |
| `PATCH /option-choices/{id}/available` | `{available}` (toque "Agotado") | `OptionGroup` |
| `PATCH /option-choices/{id}/active` | `{active}` | `OptionGroup` |
| `PUT /option-groups/{id}/choices/order` | `{ids}` | 204 |

- `POST/PATCH /products`: `optionGroupIds` opcional (en `PATCH`, `null`/ausente = no cambiar; `[]` = quitar todos).
- Cada producto que ve ADMIN, WAITER y CASHIER (`GET /products` y las respuestas de escritura) trae `optionGroups`: grupos **activos** con opciones **activas**, en el orden asignado, con `soldOut` calculado. **Cocina** recibe `KitchenProductResponse` sin `optionGroups` porque no ve precios (CA-15).
- `options: [{groupName, name, extraPrice}]` en: detalle de cuenta (`AccountDetailResponse.ItemResponse`, usado por mesero, cajero y ADMIN), pedidos (`OrderResponse.Item`), "Listos" del mesero y notificaciones `item.ready`, comprobante de pago (`PaymentReceiptResponse.items`, nuevo: platos cobrados sin cancelados) y evento interno `CommandSentEvent`. `unitPrice` ya incluye los recargos.
- **Cocina** (`GET /kitchen/board` y `kds.command.created`): `options: [{groupName, name}]` **sin `extraPrice`** (CA-15: cocina no ve precios).

## 5. Datos de ejemplo (opcional)

`backend/src/main/resources/seed/option-groups-sample.sql` crea, de forma idempotente, Gaseosa personal 350ml → Sabor (Coca-Cola, Manzana, Naranja, Uva, Colombiana), Cerveza → Marca (Águila, Poker, Club Colombia) y Arepa rellena → Tipo (Ranchera, De la casa), todos obligatorios y de una sola opción. **Flyway no lo ejecuta**; solo para pruebas/demo:

```
psql "$DB_URL" -f backend/src/main/resources/seed/option-groups-sample.sql
```

Si los productos ya existen no cambia su precio, solo les asigna el grupo. Las opciones nacen sin inventario ligado (se ligan desde la pantalla de administración).

## 6. Pruebas

- Unidad: `OptionSelectionServiceTest`, `OptionGroupRulesTest`, `SaleStockServiceTest` (descuento por opción), `CommandServiceStockTest` (precio congelado, todo o nada), `StreamPublisherTest`.
- Seguridad (slice, sin BD): `UsersApiSecuritySliceTest` (`optionEndpointsAreAdminOnly`, `adminManagesOptions`, `waiterReadsOptionsThroughTheMenu`).
- Integración (requiere `DB_TEST_URL`, ver `docs/21`): `OptionsIntegrationTest` (gaseosa, cerveza, arepa, agotado, cancelación, reutilización).
