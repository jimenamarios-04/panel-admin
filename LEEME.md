# A.S. Computadoras: sitio con panel de administración

Sitio público en `/` y panel en `/admin/` (pide contraseña).
Desde el panel puedes editar **textos**, **servicios** y **galería de fotos y video**. Los datos de contacto (teléfono, dirección, correo) siguen fijos en `src/template.html`.

## Puesta en marcha (una sola vez)
 
### 1. Subir a GitHub
Descomprime el zip y sube TODO el contenido a un repositorio (incluye `.gitignore`; no subas `node_modules`).

### 2. Crear el almacenamiento (KV)
Cloudflare > Storage & Databases > KV > **Create namespace** (nombre: `SITE`).
Copia su **ID** y pégalo en `wrangler.jsonc`, en lugar de `PEGA_AQUI_EL_ID_DEL_KV`. Guarda el cambio en GitHub.

### 3. Conectar GitHub al Worker
Workers & Pages > `morning-grass-3ac1` > Settings > Build > **Connect** y elige tu repositorio.
- Build command: (vacío)
- Deploy command: `npx wrangler deploy`
El nombre en `wrangler.jsonc` ya es `morning-grass-3ac1`; debe coincidir con el Worker.

### 4. Poner la contraseña
Worker > Settings > **Variables and Secrets** > Add > tipo **Secret**:
- Nombre: `ADMIN_PASSWORD`
- Valor: tu contraseña (larga, mínimo 12 caracteres)
Después haz Deploy otra vez para que la tome.

### 5. Entrar
`https://ascomputadoras.org/admin/`

## Uso diario
- Cada cambio se guarda con **Guardar cambios** y se ve de inmediato en el sitio. No hace falta volver a publicar en GitHub.
- Fotos: máx. 6 MB (se reducen solas). Video: máx. 24 MB (MP4 o WebM).
- Cambiar la contraseña: edita el secreto `ADMIN_PASSWORD` y haz Deploy.
- Tras 5 intentos fallidos, la IP se bloquea 15 minutos.

## Límites del plan gratuito de KV
1,000 escrituras por día y 100,000 lecturas por día; archivos de hasta 25 MB. Para este uso sobra.

## Probar en tu computadora
```
npm install
copy .dev.vars.example .dev.vars   (y escribe tu contraseña de prueba)
npm run dev
```
Abre http://localhost:8787 y http://localhost:8787/admin/

## Estructura
- `src/worker.js`: rutas, login y API
- `src/template.html`: plantilla de la página
- `src/defaults.js`: textos, servicios y galería originales
- `public/admin/`: el panel
- `public/assets/`: imágenes y video originales
