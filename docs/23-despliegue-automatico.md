# 23. Despliegue automático (GitHub Actions → VPS)

Cada push a `main` corre las pruebas y, si pasan, despliega al VPS con **los mismos scripts** que se usan a mano (`deploy/`). Es el mismo esquema que La Cava.

> Nota: existe también `docs/23-aceptacion-qa.md` (numeración previa). Este documento reemplaza el layout antiguo de `docs/22` (`/opt/mongui/mongui.jar` y `/var/www/mongui`).

## 1. Cómo funciona

```
push a main ─► job test ─► job deploy (environment "production", un solo deploy a la vez)
                │              │
                │              ├─ build-release.sh → deploy/out/mongui-<commit>.tar.gz (app.jar + dist/ + VERSION + remote-install.sh)
                │              ├─ sube el paquete como artefacto (30 días, para rollback manual)
                │              └─ deploy.sh → scp + ssh + sudo /opt/deploy/remote-install-mongui mongui 8082 <paquete>
                └─ mvnw verify (PostgreSQL 17, mongui_test) · npm test · deploy/tests/run-tests.sh
```

`remote-install.sh` (en el servidor, como root):

1. Valida el paquete y que exista `/etc/mongui/mongui.env`.
2. **Si ya hay una versión instalada, respalda la base** con `runuser -u postgres -- pg_dump -Fc mongui` en `/var/backups/mongui/predeploy_<versión>_<fecha>.dump` y conserva los últimos 10. Si el respaldo falla, **aborta sin tocar nada**. Es necesario porque Flyway migra al arrancar y volver al jar anterior **no deshace las migraciones**.
3. Guarda la versión actual en `/opt/mongui/previous/`, instala la nueva y reinicia el servicio.
4. Espera `GET /api/v1/health` con `"status":"UP"` (90 s). Si no responde, restaura `previous/` y sale con error.

Layout en el servidor: `/opt/mongui/{app.jar, dist/, VERSION, previous/}`.

## 2. Setup único del servidor

Todo esto lo ejecuta una persona con acceso al VPS (`deploy` con sudo, o la consola web). El VPS es **compartido** con La Cava y ProtoSport: no tocar sus archivos.

```bash
# 1. Paquetes (si no están): Java 21, PostgreSQL, nginx, certbot
sudo apt install -y openjdk-21-jre-headless postgresql nginx certbot

# 2. Base de datos y rol
sudo -u postgres psql -c "CREATE USER mongui WITH PASSWORD '<CAMBIAR>';"
sudo -u postgres psql -c "CREATE DATABASE mongui OWNER mongui ENCODING 'UTF8';"

# 3. Usuario de sistema y carpetas
sudo useradd --system --home /opt/mongui --shell /usr/sbin/nologin mongui
sudo install -d -o root -g mongui -m 755 /opt/mongui
sudo install -d -o root -g mongui -m 750 /etc/mongui
sudo install -d -o postgres -g postgres -m 750 /var/backups/mongui   # respaldos (backup.sh y pre-deploy)
sudo install -d -m 755 /opt/deploy
```

### 2.1 Variables de entorno

Desde el repo (o copiando `deploy/env/mongui.env.example` renderizado):

```bash
bash deploy/render.sh deploy/apps/mongui.conf        # genera deploy/out/mongui/ (no se versiona)
scp deploy/out/mongui/* deploy@179.197.95.218:~/     # o copiar los archivos a mano
# en el servidor:
sudo install -o root -g mongui -m 640 ~/mongui.env.example /etc/mongui/mongui.env
sudoedit /etc/mongui/mongui.env                      # completar DB_PASSWORD, JWT_SECRET, TABLE_SECRET, ADMIN_*
```

`JWT_SECRET` y `TABLE_SECRET`: 32+ caracteres, distintos (`openssl rand -base64 48`). No cambiarlos después (`TABLE_SECRET` invalida los QR impresos). No hay `QR_SECRET`, `BUSINESS_*` ni `MENU_SEED_ENABLED`: son de La Cava.

### 2.2 Servicio systemd

```bash
sudo install -m 644 ~/mongui.service /etc/systemd/system/mongui.service
sudo systemctl daemon-reload && sudo systemctl enable mongui   # arranca con el primer deploy
```

### 2.3 nginx y HTTPS (sitio HTTP temporal → certbot → sitio final)

```bash
# Zona de limitación de login: el VPS ya la tiene si La Cava está instalada.
test -f /etc/nginx/conf.d/rate-limit.conf || sudo install -m 644 deploy/nginx/rate-limit.conf /etc/nginx/conf.d/rate-limit.conf
# NO instalarla si existe: definir la zona "login" dos veces rompe "nginx -t". Monguí reutiliza la existente.

sudo install -m 644 ~/mongui.http.nginx.conf /etc/nginx/sites-available/mongui.conf
sudo ln -s /etc/nginx/sites-available/mongui.conf /etc/nginx/sites-enabled/mongui.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/html -d monguitierrasabor.innovaql.com

sudo install -m 644 ~/mongui.nginx.conf /etc/nginx/sites-available/mongui.conf   # sitio final con HTTPS
sudo nginx -t && sudo systemctl reload nginx
```

El DNS ya apunta a `179.197.95.218` (verificado el 2026-12-09).

### 2.4 Instalador fijado y sudoers

El instalador que corre con sudo **no** es el del paquete: es una copia fija, de root, que `deploy` no puede editar.

```bash
sudo install -o root -g root -m 755 deploy/remote-install.sh /opt/deploy/remote-install-mongui
echo 'deploy ALL=(root) NOPASSWD: /opt/deploy/remote-install-mongui mongui 8082 *' | sudo tee /etc/sudoers.d/deploy-mongui
sudo chmod 440 /etc/sudoers.d/deploy-mongui && sudo visudo -cf /etc/sudoers.d/deploy-mongui
```

> **Cada vez que cambie `deploy/remote-install.sh` hay que reinstalar el instalador fijado** (el comando `install` de arriba). El deploy automático usa la copia de `/opt/deploy`, no la del paquete.

### 2.5 Llave SSH solo para CI

No usar la llave personal de WSL. Generar una nueva (en cualquier equipo) y borrar la privada local después de cargarla en GitHub:

```bash
ssh-keygen -t ed25519 -C "github-actions-mongui" -f mongui_ci -N ""
# publica: agregar mongui_ci.pub a ~deploy/.ssh/authorized_keys en el VPS
```

### 2.6 Secretos en GitHub

Repositorio `haperez86/mongui-tierra-sabor` → Settings → Environments → **production** (crearlo; se recomienda exigir aprobación manual si se quiere un freno) → Environment secrets:

| Secreto | Valor |
|---|---|
| `DEPLOY_SSH_KEY` | contenido completo de `mongui_ci` (la llave **privada**) |
| `DEPLOY_KNOWN_HOSTS` | salida de `ssh-keyscan -p 22 179.197.95.218` |

## 3. Primer deploy

Con el servidor listo, hacer merge a `main` (o ejecutar el workflow a mano: Actions → Deploy → Run workflow). En el primer arranque Flyway aplica todas las migraciones y `FirstAdminInitializer` crea el administrador si la base no tiene usuarios. Verificar:

```bash
curl -s https://monguitierrasabor.innovaql.com/api/v1/health      # {"status":"UP","db":"UP"}
sudo systemctl status mongui && journalctl -u mongui -n 50
```

Después, quitar `ADMIN_PASSWORD` de `/etc/mongui/mongui.env`.

## 4. Operación

- **Deploy manual** (mismo script que CI): `bash deploy/build-release.sh deploy/apps/mongui.conf && bash deploy/deploy.sh deploy/apps/mongui.conf deploy/out/mongui-<versión>.tar.gz` (necesita llave SSH con acceso a `deploy@`).
- **Rollback del jar:** automático si el health falla. Manual: descargar el artefacto `release-package` de una corrida anterior y pasarlo a `deploy.sh`.
- **Rollback de datos:** las migraciones no se deshacen. Si una versión migró la base y hay que volver atrás, restaurar el respaldo previo y reinstalar el jar anterior. `<versión>` es la que se estaba instalando cuando se tomó el respaldo; el jar anterior está en `/opt/mongui/previous/`.

  ```bash
  sudo systemctl stop mongui
  sudo -u postgres dropdb mongui
  sudo -u postgres createdb -O mongui -E UTF8 mongui
  sudo -u postgres pg_restore -d mongui --no-owner --role=mongui /var/backups/mongui/predeploy_<versión>_<fecha>.dump
  sudo cp /opt/mongui/previous/app.jar /opt/mongui/app.jar
  sudo rm -rf /opt/mongui/dist && sudo cp -r /opt/mongui/previous/dist /opt/mongui/dist
  sudo cp /opt/mongui/previous/VERSION /opt/mongui/VERSION
  sudo chown -R root:mongui /opt/mongui && sudo systemctl start mongui
  curl -s https://monguitierrasabor.innovaql.com/api/v1/health
  ```

  Los respaldos previos (`predeploy_*.dump`, últimos 10) y los diarios de `backup.sh` (`mongui_*.dump`, últimos 14) comparten carpeta pero cada mecanismo rota solo los suyos.
- **Pruebas de los scripts:** `bash deploy/tests/run-tests.sh` (usa fakes de ssh, systemctl, curl, runuser; no toca ningún servidor).
- Solo `backup.sh` (respaldo programado) se conserva fuera de este flujo: `sudo cp deploy/backup.sh /opt/mongui/backup.sh`.
