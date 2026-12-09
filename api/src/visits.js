import net from 'node:net';
import geoip from 'geoip-country';
import { pool } from './db.js';

/**
 * IP del visitante.
 * La API solo es accesible a través de nginx (contenedor "web"), que reemplaza X-Real-IP por la IP real
 * de quien se conecta: un visitante no puede falsificarla.
 * Si el sitio pasa por el proxy de Cloudflare (nube naranja), quien se conecta a nginx es Cloudflare y la
 * IP del visitante viene en CF-Connecting-IP. Ese encabezado solo se usa con TRUST_CLOUDFLARE=true (si no,
 * cualquiera podría inventarlo conectándose directo al servidor).
 */
export function clientIp(req) {
  const candidates = [
    trustCloudflare() ? req.get('cf-connecting-ip') : null,
    req.get('x-real-ip'),
    req.socket?.remoteAddress,
  ];
  for (const c of candidates) {
    const ip = String(c ?? '').trim().replace(/^::ffff:/, ''); // IPv4 escrita como IPv6
    if (net.isIP(ip)) return ip;
  }
  return null;
}

const trustCloudflare = () => process.env.TRUST_CLOUDFLARE === 'true';

/**
 * Ubicación aproximada.
 *  - País: el que informa Cloudflare (si se confía en él) o, si no, la base GeoLite2 de MaxMind incluida en
 *    el paquete geoip-country (sin conexión a internet, se actualiza con el paquete).
 *  - Región y ciudad: solo con Cloudflare, activando en su panel Rules → Settings →
 *    "Add visitor location headers" (gratis).
 */
export function geoOf(req, ip) {
  const cf = trustCloudflare();
  const head = (name, max) => {
    if (!cf) return null;
    const v = String(req.get(name) ?? '').trim();
    if (!v) return null;
    // Cloudflare envía los nombres con caracteres no ASCII codificados (p. ej. "Vi%C3%B1a del Mar")
    try { return decodeURIComponent(v).slice(0, max); } catch { return v.slice(0, max); }
  };
  let country = head('cf-ipcountry', 2);
  if (!country || !/^[A-Z]{2}$/.test(country) || country === 'XX' || country === 'T1') country = geoip.lookup(ip)?.country ?? null;
  return { country, region: head('cf-region', 80), city: head('cf-ipcity', 80) };
}

/** Navegadores automáticos (buscadores, vistas previas de enlaces, monitores): no cuentan como visitas. */
export function isBot(ua) {
  return !ua || /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|headless|lighthouse|monitor|curl|wget|python|axios|node-fetch|go-http/i.test(ua);
}

/**
 * Plazos de conservación de la política de privacidad:
 *  - visitas: VISITS_RETENTION_DAYS (365 días por defecto)
 *  - mensajes del formulario: CONTACT_RETENTION_DAYS (730 días = 24 meses por defecto), contados desde el
 *    último mensaje de ese mismo email
 */
export async function purgeExpired() {
  const days = (name, def) => Math.max(1, Number(process.env[name]) || def);
  try {
    const v = await pool.query(`DELETE FROM visits WHERE created_at < NOW() - make_interval(days => $1)`, [days('VISITS_RETENTION_DAYS', 365)]);
    const c = await pool.query(
      `DELETE FROM contact_requests r
        WHERE (SELECT MAX(created_at) FROM contact_requests x WHERE lower(x.email) = lower(r.email)) < NOW() - make_interval(days => $1)`,
      [days('CONTACT_RETENTION_DAYS', 730)]);
    if (v.rowCount || c.rowCount) console.log(`Datos vencidos eliminados: ${v.rowCount} visitas, ${c.rowCount} mensajes`);
  } catch (err) {
    console.error('No se pudieron eliminar los datos vencidos:', err.message);
  }
}
