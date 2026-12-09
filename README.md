# Gestión del gimnasio

App web de un solo archivo, sin build y sin servidor, pensada para la dueña de un gimnasio. Sirve para llevar los socios, las cuotas (con aviso por WhatsApp), la asistencia, los planes y la rutina de cada socio, con los kilos y las repeticiones y un mapa que muestra qué músculos se están recuperando.

## Cómo publicarla (GitHub y Cloudflare Pages)

1. Subí el contenido de esta carpeta a la raíz de un repositorio de GitHub. El archivo `index.html` tiene que quedar en la raíz.
2. En Cloudflare entrá a Workers y Pages, creá un proyecto de Pages y conectalo con el repositorio.
3. En framework no elijas ninguno, dejá vacío el comando de build y poné `/` como directorio de salida.
4. Cada `git push` a la rama principal publica la versión nueva.

Para que la dueña reciba una actualización, cambiá `APP_VERSION` en `version.js` y escribí lo que cambió. Cuando abra la app va a ver el aviso "Hay una versión nueva" con el botón "Actualizar" (sus datos no se tocan) y después una tarjeta con las novedades.

## Antes de cargar datos

- **Elegí el dominio definitivo antes de empezar**, sea uno de `*.pages.dev` o uno propio. Los datos se guardan por dirección: si la dirección cambia, la app aparece vacía y hay que restaurar una copia de seguridad.
- Los datos se guardan solo en el navegador de cada dispositivo (en IndexedDB; hasta la versión 1.2.0 se usaba localStorage y los datos viejos se pasan solos). No pasan por GitHub ni por Cloudflare.
- Para no perderlos, descargá una copia en Ajustes con "Descargar copia de seguridad". En el celular también podés usar "Compartir copia" y mandarla a Drive o por WhatsApp. Si la app no puede guardar, muestra un aviso rojo.
- Se puede instalar como app desde el navegador ("Agregar a pantalla de inicio" o "Instalar") y abre sin conexión.
- La página no aparece en los buscadores. La dirección es pública, pero no tiene ningún dato adentro.

## Rutina para el socio

En la ficha del socio, en "Enviar rutina al socio", podés mandar toda la rutina o un solo día. Hay dos formas:

- **WhatsApp:** se arma un mensaje de texto con los ejercicios.
- **Imprimir / PDF:** se abre una hoja con una columna para anotar el peso. En la ventana de impresión elegí "Guardar como PDF" si querés el archivo.

Si el navegador bloquea las ventanas emergentes, tenés que permitirlas para esta página.

## Ayuda dentro de la app

Arriba a la derecha hay un botón "Ayuda" con los pasos para las tareas de todos los días (cargar socios, cobrar, avisar por WhatsApp, armar rutinas, hacer copias de seguridad y actualizar). Los textos están en la lista `AYUDA` de `index.html`, por si querés cambiarlos.
