# M1 – Acceso y navegación

**Requisitos:** RF-M1-01 a RF-M1-07 · **Depende de:** refactorización (fase 1) y base de datos (fase 2).

## 1. Objetivo
Que un usuario inicie sesión, vea el menú según su rol y no pueda entrar a secciones sin permiso.

## 2. Rutas y protección

| Ruta | Pública | Permiso requerido | Contenido |
|---|---|---|---|
| `/` | sí | — | Redirige: con sesión → `/dashboard`; sin sesión → `/login` |
| `/login` | sí | — | Formulario de acceso |
| `/forgot-password`, `/reset-password`, `/auth/callback` | sí | — | Recuperación de contraseña |
| `/dashboard` | no | `obras.ver` | Tablero (M4) |
| `/dashboard/obras/[id]` | no | `obras.ver` | Detalle de obra (M4) |
| `/dashboard/carga` | no | `datos.cargar` | Carga de datos (M2) |
| `/dashboard/documentos` | no | `documentos.procesar` | Documentos (M3) |
| `/dashboard/asistente` | no | `asistente.usar` | Asistente IA (M5) |
| `/dashboard/metricas` | no | `metricas.ver` | Métricas (M6) |

- `src/proxy.ts` solo verifica **sesión** (rápido). Los **permisos** se verifican en cada `page.tsx` con `requirePagePermission('datos.cargar')`, que renderiza `<NoPermission />` si falta.
- Cada Server Action vuelve a verificar el permiso con `requirePermission()` (nunca confiar en que la UI ocultó el botón).

## 3. Funciones

### `getCurrentUserContext()` — `src/lib/auth/permissions.ts`
```ts
type UserContext = {
  userId: string
  organizationId: string
  fullName: string
  email: string
  role: { key: 'gerente' | 'residente' | 'cabo'; displayName: string }
  capabilities: string[]
}
export async function getCurrentUserContext(): Promise<UserContext | null>
```
- Usa `createClient()` (servidor), `auth.getUser()` y una sola consulta: `users` con `roles(key, display_name, capabilities)`.
- Envuelta en `cache()` de React para que se ejecute una vez por petición.
- Si el usuario existe en Auth pero no en `public.users` o `is_active = false` → devuelve `null` y el layout cierra sesión con el mensaje "Tu cuenta no está activa".

### `hasPermission(ctx, cap)` / `requirePermission(cap)` / `requirePagePermission(cap)`
- `hasPermission`: pura, `ctx.capabilities.includes(cap)`.
- `requirePermission`: para Server Actions; lanza `new PermissionError(cap)` (clase propia) que la acción convierte en `{ ok: false, error: 'No tienes permiso para realizar esta acción.' }`.
- `requirePagePermission`: para páginas; devuelve `ctx` o renderiza `<NoPermission />`.

### Inicio y cierre de sesión — `src/app/auth/actions.ts`
- `login(formData)`: valida con zod (`email` válido, `password` mínimo 8). Llama `signInWithPassword`. Error → `/login?error=Correo o contraseña incorrectos`. Éxito → redirige al parámetro `redirect` si empieza con `/dashboard`, si no a `/dashboard`.
- `signout()`: `signOut()` y redirige a `/login`.

## 4. Interfaz

### 4.1 Login
- Tarjeta centrada con el nombre "Duspine", subtítulo "Panel de control de obra".
- Campos: correo, contraseña (con botón mostrar/ocultar, se conserva `password-input.tsx`), botón "Iniciar sesión" con estado de carga.
- Enlace "¿Olvidaste tu contraseña?".
- Bajo el formulario, **solo en desarrollo** (`process.env.NODE_ENV !== 'production'`): lista de las 3 cuentas demo con un botón "Usar" que llena los campos. Ayuda en la demostración.

### 4.2 Layout del dashboard
- Sidebar (shadcn `sidebar`) colapsable:
  - Encabezado: "Duspine" + nombre de la organización.
  - Ítems (en este orden): Tablero (`LayoutDashboard`), Carga de datos (`Upload`), Documentos (`FileText`), Asistente IA (`Bot`), Métricas (`Gauge`). Cada ítem declara su permiso y se oculta si el usuario no lo tiene.
  - Pie: nombre del usuario, rol en una insignia y menú con "Cerrar sesión".
- Header: botón para colapsar, breadcrumb dinámico en español y, a la derecha, una insignia de estado de Ollama (ver §5).

### 4.3 `<NoPermission />`
Ícono de candado, texto "No tienes permiso para ver esta sección" y botón "Volver al tablero".

## 5. Indicador de estado de Ollama (header)
- Server Action `getOllamaStatus()` hace `GET {OLLAMA_BASE_URL}/api/tags` con timeout de 1500 ms.
- Insignia verde "IA local activa" si responde y existen los modelos configurados; amarilla "Falta modelo: <nombre>" si responde sin el modelo; roja "Ollama apagado" si no responde.
- Se consulta al cargar el layout y cada 30 s en el cliente.

## 6. Criterios de aceptación
- [ ] Sin sesión, `/dashboard/carga` redirige a `/login?redirect=/dashboard/carga` y tras iniciar sesión vuelve ahí.
- [ ] `cabo@duspine.test` ve solo Tablero y Asistente IA en el menú.
- [ ] `cabo@duspine.test` abriendo `/dashboard/carga` por URL ve `<NoPermission />`.
- [ ] Credenciales incorrectas muestran "Correo o contraseña incorrectos" sin recargar la página.
- [ ] Con Ollama apagado, la insignia dice "Ollama apagado"; al encenderlo cambia a verde en ≤ 30 s.

## 7. Pruebas
- Unitarias: `hasPermission` (rol con y sin permiso); validación zod del login.
- E2E (Playwright): login de los 3 usuarios y verificación de los ítems visibles del menú.
