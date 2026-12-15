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
Sin esto, cualquiera que tenga el link podría ver y cambiar los datos.
1. **Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. Poné el dominio de la app y una política que permita **solo los mails** de la dueña y de quien administre.
3. En el proyecto de Pages, **Settings → Variables and Secrets**, agregá `REQUIRE_ACCESS` con el valor `1`. Así la nube rechaza pedidos que no pasaron por Access.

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
