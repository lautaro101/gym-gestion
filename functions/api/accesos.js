/* Accesos de las socias.
   Cada socia tiene un link personal: /socio/nombre-CODIGO, donde CODIGO son 32 letras y números al azar.
   El nombre del link es solo para que se vea lindo; lo que vale es el código.

   Rutas públicas (las usa la socia, sin mail de Cloudflare):
     GET  /api/socio/yo?t=CODIGO          -> {nombre}  (404 si el link no existe o está cortado)
   Rutas de la administración (pasan por Cloudflare Access):
     POST /api/accesos/crear   {socio, nombre}  -> crea el link, o devuelve el que ya tiene
     POST /api/accesos/nuevo   {socio, nombre}  -> genera un link nuevo; el anterior deja de funcionar
     POST /api/accesos/cortar  {socio}          -> desactiva el link */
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
  tablaLista.add(env.DB);
}

const nuevoCodigo = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");

export const slug = n => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "") || "socio";

const linkDe = (request, nombre, token) => new URL(request.url).origin + "/socio/" + slug(nombre) + "-" + token;

export async function onRequest({ request, env, ruta }) {
  if (!env.DB) return json({ error: "sin_db" }, 500);

  // ---- pública: la socia abre su link ----
  if (ruta === "/api/socio/yo") {
    if (request.method !== "GET") return json({ error: "metodo" }, 405);
    const t = new URL(request.url).searchParams.get("t") || "";
    if (!/^[0-9a-f]{32}$/.test(t)) return json({ error: "link_invalido" }, 404);
    await tabla(env);
    const f = await env.DB.prepare("SELECT nombre, activo FROM accesos WHERE token = ?").bind(t).first();
    if (!f || !f.activo) return json({ error: "link_invalido" }, 404);
    await env.DB.prepare("UPDATE accesos SET ultimo = ? WHERE token = ?").bind(new Date().toISOString(), t).run();
    return json({ nombre: f.nombre });   // solo el nombre: nada más sale por esta ruta pública
  }

  // ---- administración: solo con Cloudflare Access ----
  const ac = await verificarAcceso(request, env);
  if (!ac.ok) return json({ error: ac.error }, ac.status);
  if (request.method !== "POST") return json({ error: "metodo" }, 405);
  const accion = ruta.replace("/api/accesos/", "");
  if (!["crear", "nuevo", "cortar"].includes(accion)) return json({ error: "no_existe" }, 404);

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
