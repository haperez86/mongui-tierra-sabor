# 17 · Límites conocidos y requisitos de despliegue

> Decisiones de la Fase 1 que condicionan el despliegue. Cada requisito de la sección 3 debe estar resuelto antes de exponer la aplicación a Internet.

## 1. Autorización por ruta y por método

- Las reglas por ruta viven en `SecurityConfig` y se evalúan en la cadena de filtros, **antes** de enlazar y validar el cuerpo. Un usuario sin permiso recibe **403** aunque el cuerpo sea inválido (sin mensajes de validación); sin token recibe **401**.
- `@PreAuthorize` en cada método queda como segunda capa. Las dos deben coincidir.
- **Convención:** al agregar un controlador, su regla por ruta se agrega en `SecurityConfig` en el mismo cambio, con la regla más específica primero. Las rutas no listadas exigen solo estar autenticado (`anyRequest().authenticated()`), así que una ruta nueva sin regla queda abierta a cualquier rol hasta que se agregue.
- Hoy: `GET /api/v1/users/waiters` → ADMIN y CASHIER; `/api/v1/users` y `/api/v1/users/**` → ADMIN.

## 2. Idempotencia: ventana de 24 horas

- La cabecera `Idempotency-Key` protege reintentos durante **24 horas** (`IdempotencyService.RETENTION`). La clave se guarda con la respuesta completa, que puede incluir datos del cliente, por eso no se conserva indefinidamente.
- Pasada la ventana, la misma clave se ejecuta como una solicitud nueva. Los clientes deben generar una clave nueva por intención de operación y no reutilizarla al día siguiente.
- `IdempotencyService.purgeExpired()` borra las claves de más de 24 horas. `IdempotencyPurgeJob` la ejecuta cada hora (`app.idempotency.purge-interval`, primer retraso `app.idempotency.purge-initial-delay`, formato ISO-8601).
- La purga es **segura y repetible**:
  - borra por antigüedad con corte estricto (`created_at < ahora - 24 h`), así que repetirla no hace daño, ni siquiera con varias instancias a la vez;
  - trabaja por lotes de 1.000 filas, con un tope de 100 lotes por pasada, y cada lote confirma por separado;
  - usa `FOR UPDATE SKIP LOCKED`: salta cualquier fila que otra transacción esté usando en lugar de esperarla;
  - una solicitud en curso no puede ser alcanzada: su fila es de ahora (nunca cumple el corte) y, mientras no confirma, es invisible para el borrado.
- El índice `idx_idempotency_key_created_at` está en la migración `V2`.

## 3. Requisitos de despliegue

### 3.1 Límite de intentos de login en nginx (obligatorio)

El bloqueo de login de la aplicación vive en memoria (decisión D9: una sola instancia) y tiene límites, descritos en 4. Por eso **nginx debe limitar por IP** las peticiones a `POST /api/v1/auth/login`, por ejemplo con `limit_req_zone` sobre `$binary_remote_addr` y `limit_req` en esa ubicación, con una tasa baja y una ráfaga corta, devolviendo 429. La plantilla de nginx de La Cava ya definía una zona `login`; se retoma en la fase de despliegue.

Condiciones para que el límite sea válido:

- La aplicación solo escucha en `127.0.0.1`; el único acceso público es nginx.
- nginx pasa la IP real al backend solo si se confía en él; el límite por IP se aplica en nginx, no en la aplicación.

### 3.2 Una sola instancia del backend

El bloqueo de login y los emisores SSE (fases posteriores) viven en memoria. Escalar a varias instancias exige moverlos a PostgreSQL (`LISTEN/NOTIFY` para tiempo real, una tabla para intentos de login).

## 4. Límites conocidos del bloqueo de login

`AttemptLimiter` cuenta intentos fallidos por usuario, en memoria. Tras 5 fallos seguidos, bloquea ese usuario 15 minutos.

| Límite | Efecto | Mitigación |
|---|---|---|
| El contador se pierde al reiniciar el servicio | Un reinicio levanta los bloqueos | Aceptado con una sola instancia; nadie externo puede forzar un reinicio |
| Cuenta por usuario, no por IP | Quien conozca un usuario (p. ej. `admin`) puede bloquearlo 15 min con 5 intentos | Límite por IP en nginx (3.1). El bloqueo se levanta solo |
| Capacidad de 10.000 usuarios distintos | Quien inunde con más de 10.000 usuarios inexistentes puede desalojar contadores sin bloqueo | BCrypt es lento y nginx limita por IP (3.1); los usuarios bloqueados no se desalojan |
| Una sola instancia | Con varias, cada una cuenta aparte | Ver 3.2 |
| El mensaje es idéntico para usuario inexistente, clave errónea, usuario inactivo y bloqueo | No hay enumeración de usuarios | Es intencional |

## 5. Referencias

Decisiones D9, D24 y D27 de La Cava (`docs/16`), `SecurityConfig`, `AttemptLimiter`, `IdempotencyService`.
