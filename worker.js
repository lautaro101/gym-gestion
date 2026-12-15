/* Worker mínimo: atiende /api/sync con la base D1 y entrega el resto de la app como siempre. */
import { onRequest } from "./functions/api/sync.js";

export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (u.pathname === "/api/sync") return onRequest({ request, env });
    return env.ASSETS.fetch(request);
  }
};
