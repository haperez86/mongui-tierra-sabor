# 22 · Instalación y operación (un restaurante, una máquina)

> Guía para una persona técnica que no desarrolló Monguí. Todo lo que no se pudo comprobar en el código lleva **POR VERIFICAR**. Plantillas en `deploy/` (sin secretos; reemplazar cada `<CAMBIAR>`).

## 1. Topología mínima

Un servidor Linux (VPS o PC del local) con:

```
Internet/LAN --HTTPS--> nginx (443) --/api/--> backend (127.0.0.1:8082)
                          |                         |
                          +--> /var/www/mongui (SPA) +--> PostgreSQL (localhost:5432)
```

- **Mismo origen**: el frontend llama rutas relativas (`/api/v1/...`) y no hay CORS en el backend (`SecurityConfig` no lo configura). Por eso nginx debe servir la SPA y proxiar `/api/` en el mismo dominio. Frontend y API en dominios distintos **no funcionan** sin cambios de código.
- En `prod` el backend escucha solo en `127.0.0.1` (`application-prod.yml`) y confía en `X-Forwarded-*` del proxy.
- **Una sola instancia** del backend (bloqueo de login y SSE en memoria; `docs/17` §3.2).
- nginx (no Caddy) porque `docs/17` §3.1 exige limitar por IP `POST /api/v1/auth/login`; Caddy no trae limitador de tasa de serie (POR VERIFICAR si se quiere usar con un módulo).
- Requisitos: Java 21, PostgreSQL (versión mínima POR VERIFICAR; el proyecto usa el driver estándar y Flyway), nginx, certbot. Para compilar: Node/npm (`packageManager: npm@11.17.0`).

## 2. Variables de entorno (backend, perfil `prod`)

Se definen en `/etc/mongui/mongui.env` (plantilla `deploy/mongui.env.example`).

| Variable | Obligatoria | Notas (fuente) |
|---|---|---|
| `SPRING_PROFILES_ACTIVE=prod` | sí | Activa `application-prod.yml` y el creador del primer admin |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | sí | Sin valor por defecto en prod; si faltan, no arranca |
| `JWT_SECRET` | sí | Mínimo 32 bytes (`JwtProperties`). TTL del token: 10 h por defecto |
| `TABLE_SECRET` | sí | Mínimo 32 bytes (`TableProperties`). Firma QR, PIN y pase de mesa |
| `ADMIN_USERNAME`, `ADMIN_FULL_NAME`, `ADMIN_PASSWORD` | solo 1.er arranque | Clave de 8 a 72 caracteres (`UserService`) |
| `PORT` | no | 8082 por defecto |
| `MONGUI_INVENTORY_POUND_GRAMS` | no | Gramos por libra, 1 a 1000, defecto 500 (`mongui.inventory.pound-grams`). Nombre de la variable por enlace relajado de Spring: POR VERIFICAR |

Otros valores fijos: zona de negocio `America/Bogota` (`app.business-zone`), logo máx. 1 MB (`multipart` 1MB/2MB; nginx `client_max_body_size 2m`), 5 intentos de login fallidos → bloqueo 15 min.

**Importante:** `JWT_SECRET` y `TABLE_SECRET` no deben cambiar después. Cambiar `TABLE_SECRET` invalida los QR impresos (POR VERIFICAR en `docs/18`). Guárdalos en un gestor de contraseñas.

## 3. Compilar (en una máquina de build)

```bash
# Backend -> backend/target/*.jar  (nombre esperado gestion-0.0.1-SNAPSHOT.jar; POR VERIFICAR)
cd backend && ./mvnw clean verify -DskipTests   # sin pruebas: las de integración exigen una base *_test
ls target/*.jar

# Frontend -> frontend/dist/mongui-frontend/browser
cd ../frontend && npm ci && npm run build
```

## 4. Instalación en el servidor (primera vez)

```bash
# 1. Paquetes (Debian/Ubuntu)
sudo apt install -y openjdk-21-jre-headless postgresql nginx certbot python3-certbot-nginx

# 2. Base de datos
sudo -u postgres psql -c "CREATE USER mongui WITH PASSWORD '<CAMBIAR>';"
sudo -u postgres psql -c "CREATE DATABASE mongui OWNER mongui ENCODING 'UTF8';"

# 3. Usuario y carpetas
sudo useradd --system --home /opt/mongui --shell /usr/sbin/nologin mongui
sudo mkdir -p /opt/mongui /etc/mongui /var/www/mongui
sudo cp backend/target/gestion-*.jar /opt/mongui/mongui.jar
sudo cp deploy/backup.sh /opt/mongui/backup.sh && sudo chmod +x /opt/mongui/backup.sh
sudo cp -r frontend/dist/mongui-frontend/browser/. /var/www/mongui/
sudo chown -R mongui:mongui /opt/mongui

# 4. Variables (editar y completar <CAMBIAR>)
sudo cp deploy/mongui.env.example /etc/mongui/mongui.env
sudo chmod 600 /etc/mongui/mongui.env && sudoedit /etc/mongui/mongui.env

# 5. Servicio
sudo cp deploy/mongui.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now mongui

# 6. nginx + HTTPS (editar <DOMINIO>)
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/mongui
sudo ln -s /etc/nginx/sites-available/mongui /etc/nginx/sites-enabled/
sudo certbot --nginx -d <DOMINIO> && sudo nginx -t && sudo systemctl reload nginx
```

Si el servidor es solo de red local (sin dominio público), certbot no aplica: usar un certificado propio o HTTP interno (POR VERIFICAR: la cámara/QR y `window.print` del navegador pueden exigir HTTPS).

**Primer arranque:** Flyway aplica todas las migraciones (V1 a V18 hoy) y `FirstAdminInitializer` crea el administrador **solo si la base no tiene usuarios**. Si faltan las `ADMIN_*`, arranca igual pero avisa en el log y nadie podrá entrar: definirlas y reiniciar. Después de entrar, se puede quitar `ADMIN_PASSWORD` del archivo.

## 5. Verificación y logs

```bash
curl -s https://<DOMINIO>/api/v1/health      # 200 {...UP} ; 503 si la base cae. No hay actuator.
sudo systemctl status mongui
journalctl -u mongui -f                      # logs: solo salida estándar (journald)
journalctl -u mongui | grep "Primer administrador"
sudo tail -f /var/log/nginx/error.log
```

## 6. Inicialización funcional (orden recomendado)

Entrar como administrador (rutas de la app):

1. `/configuracion`: perfil del restaurante (nombre, datos fiscales/contacto que salen en recibos y tickets, logo ≤ 1 MB).
2. `/menu`: categorías y productos (precio real; el seed de demo no se usa en producción).
3. `/mesas`: crear mesas; imprimir QR en `/mesas/hoja-qr` (A4) y probar el escaneo. El QR codifica `MONGUI:MESA:<número>:<token>`, no una URL, así que **no hay URL pública base que configurar**. Hay PIN por mesa (ver `docs/18`).
4. `/usuarios`: crear un usuario por persona con su rol: Administrador, Cajero, Mesero, Preparación. Cambiar la clave inicial del admin.
5. `/inventario`: unidades de medida → artículos → presentaciones → recetas vinculadas a productos (`docs/19`, `docs/20`).
6. `/proveedores` y `/compras`: proveedores y compras iniciales; el stock inicial entra por compras/entradas o por ajuste de conteo (POR VERIFICAR la pantalla exacta del ajuste).
7. `/costos`: revisar costos y rentabilidad.
8. Caja: abrir con `/caja` antes de cobrar (`/arqueo` para el cierre).

El descuento automático de inventario (Fase 4B) **está implementado y verificado en PostgreSQL 17**: el stock baja solo al enviar la comanda a cocina (por artículo o por receta, según el modo del producto) y se repone al cancelar un plato pendiente. Por eso el stock inicial debe estar cargado antes de abrir: sin existencias suficientes la comanda se rechaza con "No hay inventario suficiente". Un plato de cocina ya en preparación o listo se cancela sin reponer, porque ya consumió sus ingredientes.

## 7. Impresión y recibos

No hay impresión directa ni servidor de impresión: recibos, tickets de comanda, hoja de QR y arqueo usan `window.print()` del navegador (`account-page`, `payments-page`, `my-activity`, `qr-sheet-page`). Basta una impresora configurada en el equipo cliente. La prueba física de impresión A4 y QR sigue pendiente (README, `docs/18`). Impresoras térmicas/tamaño de papel: POR VERIFICAR.

## 8. Respaldo y restauración

```bash
sudo -u postgres /opt/mongui/backup.sh        # /var/backups/mongui/mongui_AAAAMMDD_HHMMSS.dump, conserva 14
# Programar a diario (sudo crontab -u postgres -e):
#   30 3 * * * /opt/mongui/backup.sh >> /var/log/mongui-backup.log 2>&1
```

Copiar los `.dump` fuera de la máquina (otro disco o nube). Probar la restauración al menos una vez:

```bash
sudo systemctl stop mongui
sudo -u postgres dropdb mongui && sudo -u postgres createdb -O mongui -E UTF8 mongui
sudo -u postgres pg_restore -d mongui --no-owner --role=mongui /var/backups/mongui/<ARCHIVO>.dump
sudo systemctl start mongui
```

El logo y demás datos están en la base (`restaurant_profile`); POR VERIFICAR que no haya archivos fuera de PostgreSQL (no se encontró carpeta de subidas en la configuración).

## 9. Actualizar

```bash
sudo -u postgres /opt/mongui/backup.sh                  # 1. respaldo
sudo systemctl stop mongui                              # 2. detener
sudo cp /opt/mongui/mongui.jar /opt/mongui/mongui.jar.prev
sudo cp gestion-*.jar /opt/mongui/mongui.jar            # 3. nuevo jar
sudo rm -rf /var/www/mongui/* && sudo cp -r browser/. /var/www/mongui/   # 3. nuevo dist
sudo systemctl start mongui && journalctl -u mongui -f  # 4. Flyway migra al arrancar
curl -s https://<DOMINIO>/api/v1/health
```

**Rollback:** las migraciones no se deshacen. Si la nueva versión falla: detener, restaurar el `.dump` de antes de actualizar (sección 8), volver `mongui.jar.prev` y el `dist` anterior. `flyway.clean-disabled: true` en prod impide borrar la base por error.

## 10. Lista previa a la apertura

- [ ] `https://<DOMINIO>/api/v1/health` responde 200 y la app carga con HTTPS; recargar `/mesas` no da 404 (fallback SPA).
- [ ] Login de cada rol funciona; el admin inicial ya cambió su clave.
- [ ] Perfil del restaurante y logo correctos en un recibo impreso.
- [ ] Carta con precios reales (sin "(precio demo)" en descripciones).
- [ ] Mesas creadas, QR impresos y escaneados desde el teléfono del mesero.
- [ ] Prueba completa: pedido → cocina (Preparación) → listo → cobro (efectivo y combinado) → recibo → arqueo.
- [ ] Notificaciones en vivo (SSE) llegan sin cortarse tras minutos (nginx con `proxy_buffering off`).
- [ ] Inventario: stock inicial cargado, alertas de mínimo y recetas revisadas.
- [ ] Respaldo diario programado, una copia fuera de la máquina y una restauración probada.
- [ ] Hora del servidor correcta (`timedatectl`); el negocio opera en `America/Bogota`.
- [ ] Servicio arranca solo tras reiniciar el servidor (`systemctl is-enabled mongui nginx postgresql`).
- [ ] Secretos guardados fuera del servidor; `/etc/mongui/mongui.env` en modo 600.

## 11. Datos de demostración

`demo/restaurante-demo.html` es solo referencia visual. `backend/seed/` contiene SQL de carta de demostración para la base de **desarrollo** (no es migración, no se ejecuta en producción; precios de demo). No se revisó en esta guía ninguna credencial dentro del seed más allá de su cabecera: no se encontró ninguna en las primeras líneas (POR VERIFICAR el resto).
