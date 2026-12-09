# Gestión del gimnasio
App web de un solo archivo (sin build, sin servidor) para la dueña del gimnasio: socios, cuotas con aviso por WhatsApp, asistencia, planes y rutina de cada socio con kilos/repeticiones y mapa de recuperación muscular.

## Publicar (GitHub + Cloudflare Pages)
1. Subí el contenido de esta carpeta a la raíz de un repositorio de GitHub (`index.html` tiene que quedar en la raíz).
2. En Cloudflare: Workers y Pages → Crear → Pages → Conectar con Git → elegí el repositorio.
3. Framework: ninguno. Comando de build: vacío. Directorio de salida: `/` (la raíz).
4. Cada `git push` a la rama principal publica la versión nueva. Para que la dueña la reciba: cambiá `APP_VERSION` y escribí las novedades en `version.js`. Al abrir la app le aparece «Hay una versión nueva» con el botón «Actualizar» (sus datos no se tocan) y, después, una tarjeta «Novedades».

## Antes de cargar datos
- **Elegí el dominio definitivo antes de empezar** (el de `*.pages.dev` o uno propio). Los datos se guardan por dirección: si después cambia, la app aparece vacía y hay que restaurar una copia.
- Los datos viven **solo en el navegador** de cada dispositivo (localStorage). No pasan por GitHub ni por Cloudflare. Ajustes → «Descargar copia» y guardarla en Drive o un pendrive.
- Se instala como app desde el navegador («Agregar a pantalla de inicio» / «Instalar»). Abre sin conexión.
- `noindex`: el buscador no la lista. La dirección es pública, pero sin datos adentro.
