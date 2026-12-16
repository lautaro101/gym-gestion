# Activar la nube (Cloudflare) — paso a paso

La app funciona igual que antes. Estos pasos son para que los datos se guarden en la nube y se vean desde varios dispositivos.

## 1. Crear la base de datos
1. En Cloudflare: **Workers y Pages → D1 SQL Database → Create database**.
2. Ponele de nombre `gym-gestion` y creala.

## 2. Conectarla al proyecto
1. **Workers y Pages →** tu proyecto **→ Settings → Bindings → Add → D1 database**.
2. En **Variable name** escribí exactamente `DB` y elegí la base `gym-gestion`. Guardá.
3. Volvé a publicar el proyecto (subí los archivos nuevos a GitHub o hacé un nuevo deploy).

## 3. Proteger el acceso (importante)
Sin esto, cualquiera que tenga la dirección podría ver y cambiar los datos.
1. En Cloudflare, en el Worker, **Configuración → Dominios y rutas → workers.dev → Enable Cloudflare Access**. Después **Manage Cloudflare Access**.
2. En Zero Trust → **Access controls → Policies**, creá una política **Allow** con **Include → Emails** y poné solo los mails de la dueña y de quien administre. Asociala a la aplicación del Worker.
3. En Zero Trust → Access → Applications, abrí la aplicación y copiá el **AUD tag**. Tu dominio de equipo es `https://TU-EQUIPO.cloudflareaccess.com`.
4. En el Worker, **Configuración → Variables y secretos**, agregá:
   - `TEAM_DOMAIN` con el dominio de equipo
   - `POLICY_AUD` con el AUD tag
   - `REQUIRE_ACCESS` con el valor `1`
5. Para agregar o sacar mails más adelante, se edita la política (Zero Trust → Access controls → Policies). No hace falta tocar el código.

Con `REQUIRE_ACCESS` en `1`, la nube solo atiende pedidos con el token firmado por Cloudflare. Si falta `TEAM_DOMAIN` o `POLICY_AUD`, responde «acceso_sin_configurar».

## 4. Primera vez
- Abrí la app en el dispositivo que **ya tiene los datos**. Se suben solos a la nube y arriba debe decir **Sincronizado**.
- En los demás dispositivos, al abrir la app, se bajan los datos. Si un dispositivo ya tenía datos propios, la app pregunta cuáles conservar.
- Antes de empezar, conviene bajar una copia de seguridad desde Ajustes.

## Cómo se comporta
- Si no hay internet, los cambios quedan **Pendientes** y se suben al volver la señal.
- Gana el último que sube. Si dos dispositivos cambian cosas distintas sin haberse sincronizado, la app avisa y pregunta qué datos conservar.
- Tocando el estado de arriba se fuerza la sincronización.
- Límite: los datos completos pueden pesar hasta unos 1,9 MB. Si se llega, se avisa; en Ajustes se pueden resumir los entrenamientos viejos.

## Si tu proyecto es un Worker con archivos estáticos (no Pages)
Cloudflare no deja agregar la base desde el panel. Por eso el proyecto trae `worker.js`, `wrangler.jsonc` y `.assetsignore`.
En `wrangler.jsonc` hay que cambiar dos cosas: `TU-WORKER` por el nombre exacto de tu Worker, y `PEGAR-ACA-EL-ID-DE-LA-BASE` por el ID de la base `gym-gestion` (se ve en la página de la base, en D1).

## Portal de las socias (links personales)
Cada socia entra con un link personal, sin mail ni cuenta de Cloudflare. El link se crea desde la ficha del socio, en «Acceso al portal», y se manda por WhatsApp.

- En `wrangler.jsonc`, `run_worker_first` tiene que incluir `"/socio"` y `"/socio/*"`.
- En Cloudflare Access hay que dejar **públicas** estas dos rutas: `/socio/*` y `/api/socio/*`. Todo lo demás sigue protegido. Se hace con una segunda aplicación de Access con política **Bypass** para esas dos rutas.
- Lo que ve una socia sale solo de `/api/socio/yo` y es únicamente su nombre. Los datos del gimnasio y los links de las demás socias no se pueden pedir desde ahí.
- Para cortar un acceso o cambiarlo: ficha del socio → «Acceso al portal» → «Cortar acceso» o «Link nuevo».
- La rutina que ve la socia se publica sola desde la app de administración: cada vez que cambiás una rutina (con internet), la app la sube al link de esa socia. Si cortás el acceso, la rutina publicada se borra.
- Lo que se publica por socia es solo el nombre del gimnasio, los días, los ejercicios y las series y repeticiones. No sale ningún dato de pagos ni de teléfonos.
