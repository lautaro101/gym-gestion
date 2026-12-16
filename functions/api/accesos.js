/* Accesos de las socias.
   Cada socia tiene un link personal: /socio/nombre-CODIGO, donde CODIGO son 32 letras y números al azar.
   El nombre del link es solo para que se vea lindo; lo que vale es el código.

   Rutas públicas (las usa la socia, sin mail de Cloudflare):
     GET  /api/socio/yo?t=CODIGO          -> {nombre, rutina, actualizado, hechos}  (404 si el link no existe o está cortado)
     POST /api/socio/hice {t, dia, dn, ej:[nombres]} -> la socia confirma que hizo esos ejercicios de ese día
     POST /api/socio/deshacer {t, ts}     -> la socia anula una confirmación suya de hace menos de 10 minutos
     POST /api/socio/llegada {t, f, e, m} -> la socia cuenta cómo viene hoy: e = energía (f a full, n normal, c cansada), m = minutos que tiene (e y m vacíos: borra lo de hoy)
   Rutas de la administración (pasan por Cloudflare Access):
     POST /api/accesos/crear   {socio, nombre}  -> crea el link, o devuelve el que ya tiene
     POST /api/accesos/nuevo   {socio, nombre}  -> genera un link nuevo; el anterior deja de funcionar
     POST /api/accesos/cortar  {socio}          -> desactiva el link y borra la rutina publicada
     GET  /api/accesos/lista                    -> socias con link activo y la huella de la rutina que tienen publicada
     GET  /api/accesos/hechos?desde=N           -> entrenamientos confirmados con número mayor a N, y los números anulados en los últimos 3 días
     GET  /api/accesos/llegadas?dia=AAAA-MM-DD  -> cómo llegó hoy cada socia con link activo (energía y minutos)
     POST /api/accesos/anular  {ids:[N]}        -> el encargado borró esos entrenamientos del gestor: dejan de verse en el link de la socia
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
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS hechos (id INTEGER PRIMARY KEY AUTOINCREMENT, socio TEXT NOT NULL, dia TEXT, dn TEXT, ej TEXT NOT NULL, ts INTEGER NOT NULL, anulado INTEGER NOT NULL DEFAULT 0)"
  ).run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS llegadas (socio TEXT NOT NULL, dia TEXT NOT NULL, e TEXT, m INTEGER, ts INTEGER NOT NULL, PRIMARY KEY (socio, dia))"
  ).run();
  try { await env.DB.prepare("ALTER TABLE hechos ADD COLUMN anulado INTEGER NOT NULL DEFAULT 0").run(); } catch (e) {}   // bases creadas antes de esta columna
  tablaLista.add(env.DB);
}

const nuevoCodigo = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");

export const slug = n => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "") || "socio";

const txt = (v, max) => String(v == null ? "" : v).slice(0, max);
const DESAFIO = "Desafío extra: ";   // así se llama, en lo que confirma la socia, el desafío que aparece cuando viene a full
// «¿Cómo venís hoy?»: solo se publica si la dueña lo activó. Se arma de nuevo con los campos esperados y límites claros.
function limpiarHoy(h) {
  if (!h || typeof h !== "object" || !h.on) return null;
  const vistos = new Set(), t = [];
  for (const x of (Array.isArray(h.t) ? h.t : []).slice(0, 3)) {
    const m = Math.round(+(x && x.m)), n = Math.round(+(x && x.n)) || 0;
    if (!(m >= 5 && m <= 180) || vistos.has(m)) continue;
    vistos.add(m); t.push({ m, n: Math.max(0, Math.min(20, n)) });
  }
  t.sort((a, b) => a.m - b.m);
  return { on: true, t, r: Math.max(0, Math.min(2, Math.round(+h.r) || 0)), d: txt(h.d, 60).trim() || "Una serie extra en tus dos primeros ejercicios." };
}
// Se arma de nuevo la rutina con los campos esperados y largos acotados: nada de lo que mande la administración se guarda "tal cual"
function limpiarRutina(r) {
  if (!r || typeof r !== "object" || !Array.isArray(r.dias)) return null;
  const hoy = limpiarHoy(r.hoy);
  return {
    g: txt(r.g, 80),
    ...(hoy ? { hoy } : {}),
    ...(typeof r.v === "string" ? { v: /^\d{4}-\d{2}-\d{2}$/.test(r.v) ? r.v : "" } : {}),   // vencimiento de la cuota (vacío = todavía no pagó)
    dias: r.dias.slice(0, 14).map(d => ({
      id: txt(d && d.id, 64),
      n: txt(d && d.n, 60),
      w: [...new Set((Array.isArray(d && d.w) ? d.w : []).map(x => Math.round(+x)).filter(x => x >= 0 && x <= 6))],   // días de la semana que toca (0 = domingo)
      ej: (Array.isArray(d && d.ej) ? d.ej : []).slice(0, 40).map(e => ({
        n: txt(e && e.n, 80), t: txt(e && e.t, 30), m: txt(e && e.m, 200),
        s: Math.max(0, Math.min(20, Math.round(+(e && e.s)) || 0)),   // cantidad de series (para restar una cuando viene cansada)
        k: (Array.isArray(e && e.k) ? e.k : []).slice(0, 10).map(x => txt(x, 20))   // músculos que trabaja (para el mapa de la socia)
      }))
    })),
    // músculos y horas de recuperación de cada uno
    mus: Object.fromEntries(Object.entries(r.mus && typeof r.mus === "object" ? r.mus : {}).slice(0, 30)
      .map(([k, v]) => [txt(k, 20), [txt(Array.isArray(v) ? v[0] : "", 40), Math.max(0, Math.min(240, +(Array.isArray(v) ? v[1] : 0) || 0))]]))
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
    // lo que confirmó en las últimas 2 semanas: sirve para el «Hecho» de cada día, el mapa del cuerpo y la racha de la semana
    const { results: hs } = await env.DB.prepare("SELECT dia, dn, ej, ts FROM hechos WHERE socio = ? AND anulado = 0 AND ts > ? ORDER BY ts DESC LIMIT 60")
      .bind(f.socio, Date.now() - 14 * 86400000).all();
    const hechos = (hs || []).map(h => { let ej = []; try { ej = JSON.parse(h.ej); } catch (e) {} return { dia: h.dia, dn: h.dn, ej, ts: h.ts }; });
    const ll = await env.DB.prepare("SELECT dia, e, m FROM llegadas WHERE socio = ? ORDER BY ts DESC LIMIT 1").bind(f.socio).first();
    const llegada = ll ? { f: ll.dia, e: ll.e || "", m: ll.m || 0 } : null;   // cómo dijo que venía (la pantalla solo la usa si es de hoy)
    return json({ nombre: f.nombre, rutina, actualizado: r ? r.actualizado : null, hechos, llegada });   // solo lo de esta socia: su nombre, su rutina y lo que ya hizo
  }

  // ---- pública: la socia se equivocó y anula su confirmación (hasta 10 minutos después) ----
  if (ruta === "/api/socio/deshacer") {
    if (request.method !== "POST") return json({ error: "metodo" }, 405);
    let b;
    try { b = JSON.parse(await request.text()); } catch (e) { return json({ error: "json_invalido" }, 400); }
    const t = b && typeof b.t === "string" ? b.t : "";
    if (!/^[0-9a-f]{32}$/.test(t)) return json({ error: "link_invalido" }, 404);
    await tabla(env);
    const f = await env.DB.prepare("SELECT socio, activo FROM accesos WHERE token = ?").bind(t).first();
    if (!f || !f.activo) return json({ error: "link_invalido" }, 404);
    const ts = Math.round(+b.ts || 0);
    if (!ts || ts < Date.now() - 10 * 60000) return json({ error: "muy_tarde" }, 400);
    await env.DB.prepare("UPDATE hechos SET anulado = 1 WHERE socio = ? AND ts = ?").bind(f.socio, ts).run();
    return json({ ok: true });
  }

  // ---- pública: la socia cuenta cómo viene hoy («¿Cómo venís hoy?») ----
  if (ruta === "/api/socio/llegada") {
    if (request.method !== "POST") return json({ error: "metodo" }, 405);
    let b;
    try { const t = await request.text(); if (t.length > 2000) return json({ error: "muy_grande" }, 413); b = JSON.parse(t); } catch (e) { return json({ error: "json_invalido" }, 400); }
    const t = b && typeof b.t === "string" ? b.t : "";
    if (!/^[0-9a-f]{32}$/.test(t)) return json({ error: "link_invalido" }, 404);
    await tabla(env);
    const f = await env.DB.prepare("SELECT socio, activo FROM accesos WHERE token = ?").bind(t).first();
    if (!f || !f.activo) return json({ error: "link_invalido" }, 404);
    const dia = typeof b.f === "string" ? b.f : "";
    // la fecha la manda el celular de la socia; se acepta solo si es de ayer, hoy o mañana (por la diferencia de hora)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !(Math.abs(Date.parse(dia + "T12:00:00Z") - Date.now()) < 2 * 86400000)) return json({ error: "fecha_invalida" }, 400);
    const e = ["f", "n", "c"].includes(b.e) ? b.e : null;
    const mm = Math.round(+b.m);
    const m = mm >= 5 && mm <= 180 ? mm : null;
    const ahora = Date.now();
    if (!e && !m) {   // sacó las dos opciones: se borra lo de hoy
      await env.DB.prepare("DELETE FROM llegadas WHERE socio = ? AND dia = ?").bind(f.socio, dia).run();
      return json({ ok: true });
    }
    await env.DB.prepare(
      "INSERT INTO llegadas (socio, dia, e, m, ts) VALUES (?, ?, ?, ?, ?) ON CONFLICT(socio, dia) DO UPDATE SET e = excluded.e, m = excluded.m, ts = excluded.ts"
    ).bind(f.socio, dia, e, m, ahora).run();
    await env.DB.prepare("DELETE FROM llegadas WHERE ts < ?").bind(ahora - 60 * 86400000).run();
    return json({ ok: true });
  }

  // ---- pública: la socia confirma que hizo el entrenamiento ----
  if (ruta === "/api/socio/hice") {
    if (request.method !== "POST") return json({ error: "metodo" }, 405);
    let b;
    try { const t = await request.text(); if (t.length > 20000) return json({ error: "muy_grande" }, 413); b = JSON.parse(t); } catch (e) { return json({ error: "json_invalido" }, 400); }
    const t = b && typeof b.t === "string" ? b.t : "";
    if (!/^[0-9a-f]{32}$/.test(t)) return json({ error: "link_invalido" }, 404);
    await tabla(env);
    const f = await env.DB.prepare("SELECT socio, activo FROM accesos WHERE token = ?").bind(t).first();
    if (!f || !f.activo) return json({ error: "link_invalido" }, 404);
    const rr = await env.DB.prepare("SELECT json FROM rutinas WHERE socio = ?").bind(f.socio).first();
    let rut = null;
    if (rr) { try { rut = JSON.parse(rr.json); } catch (e) {} }
    const dia = txt(b.dia, 64), dn = txt(b.dn, 60);
    const d = rut && Array.isArray(rut.dias) ? rut.dias.find(x => (dia && x.id === dia) || (!x.id && x.n === dn)) : null;
    if (!d) return json({ error: "dia_invalido" }, 400);
    // solo se aceptan ejercicios que de verdad están en ese día
    const validos = new Set(d.ej.map(e => e.n));
    if (rut && rut.hoy && rut.hoy.on && rut.hoy.d) validos.add(DESAFIO + rut.hoy.d);   // el desafío extra de «¿Cómo venís hoy?»
    const ej = [...new Set((Array.isArray(b.ej) ? b.ej : []).map(x => txt(x, 80)).filter(x => validos.has(x)))].slice(0, 40);
    if (!ej.length) return json({ error: "sin_ejercicios" }, 400);
    const ahora = Date.now();
    const rec = await env.DB.prepare("SELECT id, ts FROM hechos WHERE socio = ? AND dn = ? AND anulado = 0 AND ts > ?").bind(f.socio, d.n, ahora - 5 * 60000).first();
    if (rec) return json({ ok: true, ts: rec.ts });   // doble toque: ya está registrado
    const tot = await env.DB.prepare("SELECT COUNT(*) AS n FROM hechos WHERE socio = ? AND anulado = 0 AND ts > ?").bind(f.socio, ahora - 86400000).first();
    if (tot && tot.n >= 10) return json({ error: "demasiados" }, 429);
    await env.DB.prepare("INSERT INTO hechos (socio, dia, dn, ej, ts) VALUES (?, ?, ?, ?, ?)").bind(f.socio, d.id || "", d.n, JSON.stringify(ej), ahora).run();
    await env.DB.prepare("DELETE FROM hechos WHERE ts < ?").bind(ahora - 90 * 86400000).run();
    return json({ ok: true, ts: ahora });
  }

  // ---- administración: solo con Cloudflare Access ----
  const ac = await verificarAcceso(request, env);
  if (!ac.ok) return json({ error: ac.error }, ac.status);
  const accion = ruta.replace("/api/accesos/", "");
  if (!["crear", "nuevo", "cortar", "lista", "rutinas", "hechos", "anular", "llegadas"].includes(accion)) return json({ error: "no_existe" }, 404);
  if (request.method !== (accion === "lista" || accion === "hechos" || accion === "llegadas" ? "GET" : "POST")) return json({ error: "metodo" }, 405);

  if (accion === "llegadas") {
    await tabla(env);
    const dia = new URL(request.url).searchParams.get("dia") || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return json({ error: "datos_invalidos" }, 400);
    const { results } = await env.DB.prepare(
      "SELECT l.socio, l.e, l.m, l.ts FROM llegadas l JOIN accesos a ON a.socio = l.socio WHERE a.activo = 1 AND l.dia = ? ORDER BY l.ts DESC LIMIT 300"
    ).bind(dia).all();
    return json({ llegadas: results || [] });
  }

  if (accion === "lista") {
    await tabla(env);
    const { results } = await env.DB.prepare(
      "SELECT a.socio AS id, r.h AS h FROM accesos a LEFT JOIN rutinas r ON r.socio = a.socio WHERE a.activo = 1"
    ).all();
    return json({ socios: results || [] });
  }

  if (accion === "hechos") {
    await tabla(env);
    const desde = Math.max(0, parseInt(new URL(request.url).searchParams.get("desde"), 10) || 0);
    const { results } = await env.DB.prepare(
      "SELECT h.id, h.socio, h.dia, h.dn, h.ej, h.ts FROM hechos h JOIN accesos a ON a.socio = h.socio WHERE a.activo = 1 AND h.anulado = 0 AND h.id > ? ORDER BY h.id LIMIT 200"
    ).bind(desde).all();
    const an = await env.DB.prepare("SELECT id FROM hechos WHERE anulado = 1 AND ts > ?").bind(Date.now() - 3 * 86400000).all();
    return json({ anulados: ((an && an.results) || []).map(x => x.id), hechos: (results || []).map(h => { let ej = []; try { ej = JSON.parse(h.ej); } catch (e) {} return { id: h.id, socio: h.socio, dia: h.dia, dn: h.dn, ej, ts: h.ts }; }) });
  }

  if (accion === "anular") {
    let b;
    try { b = await request.json(); } catch (e) { return json({ error: "json_invalido" }, 400); }
    const ids = (b && Array.isArray(b.ids) ? b.ids : []).map(x => parseInt(x, 10)).filter(x => x > 0).slice(0, 100);
    if (!ids.length) return json({ error: "datos_invalidos" }, 400);
    await tabla(env);
    for (const id of ids) await env.DB.prepare("UPDATE hechos SET anulado = 1 WHERE id = ?").bind(id).run();
    return json({ ok: true, anulados: ids });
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
