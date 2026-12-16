/* Worker: atiende la nube y entrega el resto de la app como siempre.
   /api/sync                 -> datos del gimnasio (administración, protegida por Access)
   /api/accesos/*            -> crear o cortar links de socias (administración, protegida por Access)
   /api/socio/*              -> lo que ve cada socia con su link (pública)
   /socio/lo-que-sea         -> la pantalla de las socias (pública) */
import { onRequest as sync } from "./functions/api/sync.js";
import { onRequest as accesos } from "./functions/api/accesos.js";

export default {
  async fetch(request, env) {
    const u = new URL(request.url), p = u.pathname;
    if (p === "/api/sync") return sync({ request, env });
    if (p.startsWith("/api/accesos/") || p.startsWith("/api/socio/")) return accesos({ request, env, ruta: p });
    if (p === "/socio" || p.startsWith("/socio/")) {
      // los archivos de la pantalla de socias salen tal cual; cualquier otro link (nombre-codigo) abre la misma pantalla
      if (/\.[a-z0-9]+$/i.test(p)) return env.ASSETS.fetch(request);
      return env.ASSETS.fetch(new Request(new URL("/socio/", request.url), { method: "GET", headers: request.headers }));
    }
    return env.ASSETS.fetch(request);
  }
};
