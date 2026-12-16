/* Control de acceso de la administración.
   Cloudflare Access le agrega a cada pedido un token firmado (encabezado Cf-Access-Jwt-Assertion).
   Acá se comprueba que el token sea de verdad de Cloudflare, que sea de esta aplicación y que no esté vencido.
   Variables que hay que cargar en el Worker (Configuración → Variables y secretos):
     TEAM_DOMAIN     ej: https://red-thunder-f670.cloudflareaccess.com
     POLICY_AUD      el «AUD tag» de la aplicación de Access
     REQUIRE_ACCESS  1 para exigir el token (si no está, todo funciona como antes) */

let claves = null, clavesHasta = 0;

const b64 = s => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
const jsonDe = s => JSON.parse(new TextDecoder().decode(b64(s)));

function equipo(env) {
  let t = String(env.TEAM_DOMAIN || "").trim().replace(/\/+$/, "");
  if (t && !/^https?:\/\//.test(t)) t = "https://" + t;
  return t;
}

async function traerClaves(team, forzar) {
  if (!forzar && claves && Date.now() < clavesHasta) return claves;
  const r = await fetch(team + "/cdn-cgi/access/certs");
  if (!r.ok) throw new Error("certs");
  claves = (await r.json()).keys || [];
  clavesHasta = Date.now() + 3600000;   // se vuelven a pedir cada hora
  return claves;
}

/* Devuelve {ok:true, mail} o {ok:false, status, error} */
export async function verificarAcceso(request, env) {
  const mailEncabezado = request.headers.get("Cf-Access-Authenticated-User-Email") || "";
  if (env.REQUIRE_ACCESS !== "1") return { ok: true, mail: mailEncabezado };   // protección apagada

  const team = equipo(env), aud = env.POLICY_AUD;
  if (!team || !aud) return { ok: false, status: 500, error: "acceso_sin_configurar" };

  const token = request.headers.get("Cf-Access-Jwt-Assertion") || "";
  const partes = token.split(".");
  if (partes.length !== 3) return { ok: false, status: 401, error: "no_autorizado" };

  try {
    const cab = jsonDe(partes[0]), pay = jsonDe(partes[1]);
    if (cab.alg !== "RS256") return { ok: false, status: 401, error: "no_autorizado" };

    let ks = await traerClaves(team, false);
    let jwk = ks.find(k => k.kid === cab.kid);
    if (!jwk) { ks = await traerClaves(team, true); jwk = ks.find(k => k.kid === cab.kid); }   // por si Cloudflare rotó las claves
    if (!jwk) return { ok: false, status: 401, error: "no_autorizado" };

    const clave = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const firmaOk = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", clave, b64(partes[2]), new TextEncoder().encode(partes[0] + "." + partes[1]));
    if (!firmaOk) return { ok: false, status: 401, error: "no_autorizado" };

    const ahora = Math.floor(Date.now() / 1000);
    const auds = Array.isArray(pay.aud) ? pay.aud : [pay.aud];
    if (pay.iss !== team || !auds.includes(aud)) return { ok: false, status: 401, error: "no_autorizado" };
    if (typeof pay.exp !== "number" || pay.exp <= ahora) return { ok: false, status: 401, error: "no_autorizado" };
    if (typeof pay.nbf === "number" && pay.nbf > ahora + 60) return { ok: false, status: 401, error: "no_autorizado" };

    return { ok: true, mail: pay.email || mailEncabezado };
  } catch (e) {
    return { ok: false, status: 401, error: "no_autorizado" };
  }
}
