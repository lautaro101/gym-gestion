/* Accesos de las socias.
   Cada socia tiene un link personal: /socio/nombre-CODIGO, donde CODIGO son 32 letras y números al azar.
   El nombre del link es solo para que se vea lindo; lo que vale es el código.

   Rutas públicas (las usa la socia, sin mail de Cloudflare):
     GET  /api/socio/yo?t=CODIGO          -> {nombre, rutina, actualizado}  (404 si el link no existe o está cortado)
   Rutas de la administración (pasan por Cloudflare Access):
     POST /api/accesos/crear   {socio, nombre}  -> crea el link, o devuelve el que ya tiene
     POST /api/accesos/nuevo   {socio, nombre}  -> genera un link nuevo; el anterior deja de funcionar
     POST /api/accesos/cortar  {socio}          -> desactiva el link y borra la rutina publicada
     GET  /api/accesos/lista                    -> socias con link activo y la huella de la rutina que tienen publicada
     POST /api/accesos/rutinas {rutinas:{id:{h,g,dias}}} -> publica la rutina de cada socia (solo las que tienen link activo) */
import { verificarAcceso } from "./acceso.js";

const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

const tablaLista = new WeakSet();   // bases donde ya se comprobó que la tabla existe
async function tabla(env) {
  if (tablaLista.has(env.DB)) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS accesos (socio TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1, creado TEXT NOT NULL, ultimo TEXT)"
  ).run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS rutinas (socio TEXT PRIMARY KEY, json TEXT NOT NULL, h TEXT, actualizado TEXT NOT NULL)"
  ).run();
  tablaLista.add(env.DB);
}

const nuevoCodigo = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");

export const slug = n => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "") || "socio";

const txt = (v, max) => String(v == null ? "" : v).slice(0, max);
// Se arma de nuevo la rutina con los campos esperados y largos acotados: nada de lo que mande la administración se guarda "tal cual"
function limpiarRutina(r) {
  if (!r || typeof r !== "object" || !Array.isArray(r.dias)) return null;
  return {
    g: txt(r.g, 80),
    dias: r.dias.slice(0, 14).map(d => ({
      n: txt(d && d.n, 60),
      ej: (Array.isArray(d && d.ej) ? d.ej : []).slice(0, 40).map(e => ({ n: txt(e && e.n, 80), t: txt(e && e.t, 30), m: txt(e && e.m, 200) }))
    }))
  };
}

const linkDe = (request, nombre, token) => new URL(request.url).origin + "/socio/" + slug(nombre) + "-" + token;

export async function onRequest({ request, env, ruta }) {
  if (!env.DB) return json({ error: "sin_db" }, 500);

  // ---- pública: la socia abre su link ----
  if (ruta === "/api/socio/yo") {
    if (request.method !== "GET") return json({ error: "metodo" }, 405);
    const t = new URL(request.url).searchParams.get("t") || "";
    if (!/^[0-9a-f]{32}$/.test(t)) return json({ error: "link_invalido" }, 404);
    await tabla(env);
    const f = await env.DB.prepare("SELECT socio, nombre, activo FROM accesos WHERE token = ?").bind(t).first();
    if (!f || !f.activo) return json({ error: "link_invalido" }, 404);
    await env.DB.prepare("UPDATE accesos SET ultimo = ? WHERE token = ?").bind(new Date().toISOString(), t).run();
    const r = await env.DB.prepare("SELECT json, actualizado FROM rutinas WHERE socio = ?").bind(f.socio).first();
    let rutina = null;
    if (r) { try { rutina = JSON.parse(r.json); } catch (e) {} }
    return json({ nombre: f.nombre, rutina, actualizado: r ? r.actualizado : null });   // solo lo de esta socia: su nombre y su rutina
  }

  // ---- administración: solo con Cloudflare Access ----
  const ac = await verificarAcceso(request, env);
  if (!ac.ok) return json({ error: ac.error }, ac.status);
  const accion = ruta.replace("/api/accesos/", "");
  if (!["crear", "nuevo", "cortar", "lista", "rutinas"].includes(accion)) return json({ error: "no_existe" }, 404);
  if (request.method !== (accion === "lista" ? "GET" : "POST")) return json({ error: "metodo" }, 405);

  if (accion === "lista") {
    await tabla(env);
    const { results } = await env.DB.prepare(
      "SELECT a.socio AS id, r.h AS h FROM accesos a LEFT JOIN rutinas r ON r.socio = a.socio WHERE a.activo = 1"
    ).all();
    return json({ socios: results || [] });
  }

  if (accion === "rutinas") {
    let txtBody = "";
    try { txtBody = await request.text(); } catch (e) {}
    if (txtBody.length > 1500000) return json({ error: "muy_grande" }, 413);
    let b;
    try { b = JSON.parse(txtBody); } catch (e) { return json({ error: "json_invalido" }, 400); }
    const ids = b && b.rutinas && typeof b.rutinas === "object" ? Object.keys(b.rutinas) : [];
    if (!ids.length || ids.length > 60) return json({ error: "datos_invalidos" }, 400);
    await tabla(env);
    const guardadas = [], ahora = new Date().toISOString();
    for (const id of ids) {
      if (!id || id.length > 64) continue;
      const r = limpiarRutina(b.rutinas[id]);
      if (!r) continue;
      const txtR = JSON.stringify(r);
      if (txtR.length > 40000) continue;
      const act = await env.DB.prepare("SELECT activo FROM accesos WHERE socio = ?").bind(id).first();
      if (!act || !act.activo) continue;   // solo se publica la rutina de quien tiene link activo
      await env.DB.prepare(
        "INSERT INTO rutinas (socio, json, h, actualizado) VALUES (?, ?, ?, ?) ON CONFLICT(socio) DO UPDATE SET json = excluded.json, h = excluded.h, actualizado = excluded.actualizado"
      ).bind(id, txtR, txt(b.rutinas[id].h, 40), ahora).run();
      guardadas.push(id);
    }
    return json({ guardadas });
  }

  let b;
  try { b = await request.json(); } catch (e) { return json({ error: "json_invalido" }, 400); }
  const socio = b && typeof b.socio === "string" ? b.socio.trim() : "";
  const nombre = b && typeof b.nombre === "string" ? b.nombre.trim().slice(0, 80) : "";
  if (!socio || socio.length > 64) return json({ error: "datos_invalidos" }, 400);
  if (accion !== "cortar" && !nombre) return json({ error: "datos_invalidos" }, 400);

  await tabla(env);
  const ahora = new Date().toISOString();
  const f = await env.DB.prepare("SELECT token, activo FROM accesos WHERE socio = ?").bind(socio).first();

  if (accion === "cortar") {
    if (f) await env.DB.prepare("UPDATE accesos SET activo = 0 WHERE socio = ?").bind(socio).run();
    await env.DB.prepare("DELETE FROM rutinas WHERE socio = ?").bind(socio).run();
    return json({ ok: true });
  }

  let token;
  if (!f) {
    token = nuevoCodigo();
    await env.DB.prepare("INSERT INTO accesos (socio, token, nombre, activo, creado) VALUES (?, ?, ?, 1, ?)").bind(socio, token, nombre, ahora).run();
  } else if (accion === "crear" && f.activo) {
    token = f.token;   // ya tenía link: se devuelve el mismo
    await env.DB.prepare("UPDATE accesos SET nombre = ? WHERE socio = ?").bind(nombre, socio).run();
  } else {
    token = nuevoCodigo();   // link nuevo (o se reactiva uno cortado): el código anterior queda inválido
    await env.DB.prepare("UPDATE accesos SET token = ?, nombre = ?, activo = 1, creado = ?, ultimo = NULL WHERE socio = ?").bind(token, nombre, ahora, socio).run();
  }
  return json({ url: linkDe(request, nombre, token) });
}
