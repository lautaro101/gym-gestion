## Rutina para el socio

En la ficha del socio, en "Enviar rutina al socio", podés mandar toda la rutina o un solo día. Hay dos formas:

- **WhatsApp:** se arma un mensaje de texto con los ejercicios.
- **Imprimir / PDF:** se abre una hoja con una columna para anotar el peso. En la ventana de impresión elegí "Guardar como PDF" si querés el archivo.

Si el navegador bloquea las ventanas emergentes, tenés que permitirlas para esta página.

## Ayuda dentro de la app

Arriba a la derecha hay un botón "Ayuda" con los pasos para las tareas de todos los días (cargar socios, cobrar, avisar por WhatsApp, armar rutinas, hacer copias de seguridad y actualizar). Los textos están en la lista `AYUDA` de `index.html`, por si querés cambiarlos.

## Nube (Cloudflare)

La app se sincroniza con una base D1 por medio de `functions/api/sync.js`. Los pasos para activarla están en `INSTRUCCIONES-NUBE.md`.

## Portal de las socias

En la ficha de cada socio, en "Acceso al portal", se crea un link personal y se manda por WhatsApp. La pantalla de las socias está en la carpeta `socio/` y la lógica en `functions/api/accesos.js`. Los pasos de Cloudflare están en `INSTRUCCIONES-NUBE.md`.
