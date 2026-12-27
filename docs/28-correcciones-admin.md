# 28. Correcciones del administrador

Módulo solo para el rol ADMIN (`/correcciones` en la app; API en `/api/v1/corrections`, ver `docs/06`). Sustituye las
correcciones a mano en PostgreSQL. Cada una pide **motivo** y **confirmación**, controla la concurrencia con `version`
(409 si cambió), avisa por SSE y deja una fila de auditoría (quién, cuándo, qué, antes, después y motivo).

| # | Corrección | Qué hace | Qué NO hace |
|---|---|---|---|
| 1 | Liberar mesa | La cuenta pasa a `CANCELLED` (función de la rama `feat/liberar-mesa`; se muestra en este menú) | No cambia permisos: el cajero libera sin pedidos, `force` es solo del admin |
| 2 | Quitar producto | Plato a `CANCELLED` en cuentas `OPEN` y `PAYMENT_REQUESTED`, en cualquier estado (incluido entregado); recalcula el total; una comanda sin platos activos deja de mostrarse | No actúa sobre cuentas cobradas (para eso, anular cobro) |
| 3 | Anular cobro | Cuenta y pago a `VOIDED`; el pago sale de ventas, informes y efectivo esperado; la mesa queda libre | No se permite si la caja del cobro ya cerró |
| 4 | Anular caja | Caja y sus movimientos a anulados; permite abrir una nueva | No se permite con pagos activos |
| 5 | Reiniciar datos | Borra lo operativo y reinicia contadores | Conserva usuarios, catálogo, recetas, inventario, mesas, medios de pago, perfil, proveedores y compras |

Reponer stock ("Devolver al inventario" al quitar un plato, "Reponer stock" al anular un cobro) siempre escribe
movimientos `SALE_REVERSAL` nuevos, y solo si hubo movimientos `SALE` sin reversa. `inventory_movement` no se edita
ni se borra, y el trigger `trg_inventory_movement_immutable` no se toca. La auditoría registra si se repuso.

## Estados nuevos

- `account.status = VOIDED` (terminal; conserva `closed_at`; no ocupa mesa).
- `payment.status` (`ACTIVE` / `VOIDED`, con `voided_at`, `voided_by`).
- `cash_session.status = VOIDED`, más `cash_session.version` (sube en cada cobro, movimiento, arqueo y cierre) y `voided_*`.
- `cash_movement.voided_at`.
- Tabla `correction_audit` (liberar mesa conserva `table_release_audit`; la pantalla de auditoría las une).

## Cómo afecta a informes, caja y ocupación

Ventas, informes y actividad del cajero cuentan solo pagos `ACTIVE`; el efectivo esperado, la conciliación por medio y los
movimientos de caja ignoran lo anulado; una cuenta `VOIDED` o `CANCELLED` no ocupa mesa; una caja `VOIDED` no es "la caja
abierta".

## Reiniciar datos operativos

1. Exige escribir `REINICIAR` y un motivo, y que no haya cuentas `OPEN`/`PAYMENT_REQUESTED`.
2. **Respaldo previo** con `pg_dump -Fc` (misma versión mayor que el servidor: si difiere, aborta), credenciales por
   `.pgpass` o `PGPASSWORD` del proceso hijo (nunca en argumentos), carpeta propia con permisos 700/600, espacio libre
   verificado, archivo comprobado con `pg_restore --list` y rotación de los últimos 10 (`mongui_reset_*.dump`).
   Si algo falla, **no se borra nada**.
3. Una sola transacción ejecuta `reset_operational_data(admin_id)` (V23, `SECURITY DEFINER`): bloquea las tablas, repite
   la comprobación de cuentas abiertas, hace `TRUNCATE` de lo operativo con `RESTART IDENTITY` (tickets vuelven a 1),
   conserva los movimientos de inventario que no son de venta (mismos ids) y sustituye las ventas y reversas por un
   `ADJUSTMENT` neto por insumo. `TRUNCATE` no dispara el trigger de fila, así que no se desactiva nada. Al final valida
   que `quantity_on_hand` = suma de movimientos por insumo; si no cuadra, **revierte todo** (`409 INVENTORY_MISMATCH`).
4. Consecuencias a conocer: se borra también `table_release_audit` (referencia cuentas) y las cajas, aunque estén
   abiertas; `correction_audit` se conserva y registra el reinicio. Las cuentas abiertas bloquean el reinicio, no las cajas.

Configuración en el servidor (una vez): `postgresql-client-18` instalado, carpeta `APP_BACKUP_DIR` (por defecto
`~/mongui-backups` del usuario del servicio; recomendado `/var/backups/mongui-reset`, dueño `mongui`, modo 700), clave en
`~mongui/.pgpass` (modo 600) o `DB_PASSWORD` ya presente, `APP_BACKUP_PG_DUMP` / `APP_BACKUP_PG_RESTORE` si no están en el
`PATH`. Si la aplicación se conecta con un usuario distinto del dueño de las tablas:
`GRANT EXECUTE ON FUNCTION reset_operational_data(bigint) TO <usuario_app>;` (la función corre con los derechos del dueño).

## Despliegue (el CI despliega solo al hacer push a `main`)

El PR **no se mergea** hasta cumplir esto.

1. **Orden:** primero `feat/liberar-mesa` (V21) y después `feat/correcciones-admin` (V22 y V23). Esta rama sale de la
   anterior: mergea la primera, espera su despliegue verificado y recién entonces mergea esta.
2. **Fuera del horario de servicio** (sin cuentas abiertas ni caja en uso). Nunca mergear a `main` en servicio.
3. **Respaldo manual antes de migrar** (además del `predeploy_*.dump` que hace el instalador):
   `sudo -u postgres pg_dump -Fc mongui > /var/backups/mongui/pre_V22_$(date +%Y%m%d_%H%M%S).dump`
4. Preparar el servidor para el reinicio (sección anterior) y comprobar `pg_dump --version` = versión del servidor (18).
5. Mergear a `main`; seguir el despliegue (`docs/23`). Flyway aplica V22 y V23 (V22 aborta sin cambios si hay cuentas con
   estados inválidos).
6. **Verificar:** `curl -s https://<DOMINIO>/api/v1/health`; entrar como ADMIN y abrir `/correcciones` (las cuatro listas
   cargan); como otro rol, `/api/v1/corrections/audit` responde 403; informes y caja siguen cuadrando; abrir una mesa y cobrar
   funciona. **No ejecutar "Reiniciar" en producción como prueba.**

## Reversa

Los scripts son manuales (psql), con la aplicación detenida o ya desplegada la versión anterior. Siempre respaldar antes.

```bash
sudo systemctl stop mongui
sudo -u postgres pg_dump -Fc mongui > /var/backups/mongui/antes_de_revertir_$(date +%Y%m%d_%H%M%S).dump
# V23 primero, luego V22:
sudo -u postgres psql -v ON_ERROR_STOP=1 -1 -d mongui -f deploy/rollback/V23__reset_operational_data_rollback.sql
sudo -u postgres psql -v ON_ERROR_STOP=1 -1 -d mongui -f deploy/rollback/V22__admin_corrections_rollback.sql
# desplegar de nuevo la versión anterior de la aplicación y: sudo systemctl start mongui
```

- `V22` **se niega a correr si ya hay cuentas, pagos o cajas anulados** (el esquema anterior los volvería a contar como
  ventas). En ese caso restaurar el respaldo previo a la migración (`pg_restore`, ver `docs/22` sección 8).
- `V23` solo quita la función. **Un reinicio ya ejecutado no se deshace con scripts:** se restaura el
  `mongui_reset_*.dump` que generó (carpeta de respaldos del reinicio).
- Ambos scripts borran su fila de `flyway_schema_history` para poder volver a aplicarse.

## Abonos

- **Anular abono:** en «Cuentas con abonos», con motivo. Solo cuentas vivas y con la caja del abono abierta; el saldo vuelve a subir.
- **Cerrar sin cobrar el saldo:** con motivo. Cancela los platos sin entregar, libera la mesa y registra como saldo no cobrado lo entregado menos los abonos. Si se abonó más de lo entregado, se rechaza y muestra la diferencia.
- **Anular cuenta cobrada:** anula todos sus abonos; si alguna de sus cajas está cerrada, no anula ninguno.
