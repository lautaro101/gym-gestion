/* Sincronización básica: guarda una copia de todos los datos del gimnasio en la base D1 de Cloudflare.
   GET  /api/sync  -> devuelve {rev, data}
   POST /api/sync  -> recibe {base, data}; solo guarda si «base» es la revisión actual de la nube
   Necesita una base D1 conectada con el nombre DB (ver INSTRUCCIONES-NUBE.md). */
import { verificarAcceso } from "./acceso.js";

const MAX = 1900000;   // D1 acepta filas de hasta ~2 MB

const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

export async function onRequest({ request, env }) {
  if (!env.DB) return json({ error: "sin_db" }, 500);
  // Si activás Cloudflare Access y ponés REQUIRE_ACCESS = 1, solo pasan pedidos con el token firmado por Cloudflare (ver acceso.js)
  const ac = await verificarAcceso(request, env);
  if (!ac.ok) return json({ error: ac.error }, ac.status);
  const mail = ac.mail;

  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS datos (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, rev INTEGER NOT NULL, actualizado TEXT NOT NULL, por TEXT)"
  ).run();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO datos (id, json, rev, actualizado, por) VALUES (1, '{}', 0, ?, '')"
  ).bind(new Date().toISOString()).run();

  if (request.method === "GET") {
    const f = await env.DB.prepare("SELECT json, rev, actualizado FROM datos WHERE id = 1").first();
    return json({ rev: f.rev, data: JSON.parse(f.json), actualizado: f.actualizado });
  }

  if (request.method === "POST") {
    let b;
    try { b = await request.json(); } catch (e) { return json({ error: "json_invalido" }, 400); }
    if (!b || typeof b.data !== "object" || b.data === null || !Number.isInteger(b.base)) return json({ error: "datos_invalidos" }, 400);
    const txt = JSON.stringify(b.data);
    if (txt.length > MAX) return json({ error: "muy_grande" }, 413);
    const r = await env.DB.prepare(
      "UPDATE datos SET json = ?, rev = rev + 1, actualizado = ?, por = ? WHERE id = 1 AND rev = ?"
    ).bind(txt, new Date().toISOString(), mail, b.base).run();
    if (!r.meta.changes) {
      const f = await env.DB.prepare("SELECT rev FROM datos WHERE id = 1").first();
      return json({ error: "conflicto", rev: f.rev }, 409);
    }
    return json({ rev: b.base + 1 });
  }

  return json({ error: "metodo" }, 405);
}
