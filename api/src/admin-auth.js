import crypto from 'node:crypto';
import { pool } from './db.js';

/**
 * Acceso al panel de administración.
 *  1. En la landing se escribe el código de 6 dígitos → POST /api/admin/login → se compara con el de la base
 *     (admin_access.code, a la vista: se gestiona directo en la base). Si es correcto, entrega un "ticket":
 *     pase de un solo uso que vence en 60 segundos.
 *  2. La landing abre el panel en otra pestaña con ese ticket. El panel lo canjea (POST /api/admin/session)
 *     por un token de sesión, que vence tras SESSION_HOURS sin uso.
 *  3. Cada llamada del panel lleva el token (Authorization: Bearer …) y la API lo valida en la base
 *     (de los tokens solo se guarda su hash).
 * Bloqueo: al 3.er intento fallido (desde su último acceso correcto) esa IP queda bloqueada hasta que se borren
 * sus intentos en la base (ver la vista admin_bloqueos). Además, 20 fallos en una hora entre todas las IP
 * bloquean el acceso a todos durante esa hora (frena a quien prueba desde muchas IP).
 */
const TICKET_SECONDS = 60;
const SESSION_HOURS = 8;
const MAX_FAILS_PER_IP = 3;
const GLOBAL = { max: 20, minutes: 60 };

export const CODE_RE = /^\d{6}$/;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** Fija el código (también se puede hacer directo en la base). Las sesiones abiertas se cierran (trigger). */
export async function setCode(code) {
  if (!CODE_RE.test(code)) throw new Error('El código debe tener exactamente 6 dígitos');
  await pool.query(
    `INSERT INTO admin_access (id, code) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code`, [code]);
}

/** Si no hay código en la base y está ADMIN_CODE en .env, se usa como código inicial. */
export async function seedCodeFromEnv() {
  const code = process.env.ADMIN_CODE?.trim();
  if (!code) return;
  const { rows } = await pool.query('SELECT 1 FROM admin_access WHERE id = 1');
  if (rows.length) return;
  if (!CODE_RE.test(code)) { console.error('ADMIN_CODE debe tener exactamente 6 dígitos: no se usó.'); return; }
  await setCode(code);
  console.log('Código de administración inicial tomado de ADMIN_CODE.');
}

async function blocked(ip) {
  const { rows } = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM admin_attempts a
         WHERE NOT ok AND ip IS NOT DISTINCT FROM $1
           AND created_at > COALESCE((SELECT MAX(created_at) FROM admin_attempts WHERE ok AND ip IS NOT DISTINCT FROM $1), '-infinity')) AS per_ip,
       (SELECT COUNT(*) FROM admin_attempts WHERE NOT ok AND created_at > NOW() - make_interval(mins => $2)) AS global`,
    [ip, GLOBAL.minutes]);
  return Number(rows[0].per_ip) >= MAX_FAILS_PER_IP || Number(rows[0].global) >= GLOBAL.max;
}

/** Compara en tiempo constante (no se puede adivinar el código midiendo cuánto tarda la respuesta) */
function sameCode(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function newToken(kind, ip, seconds) {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO admin_sessions (token_hash, kind, ip, expires_at) VALUES ($1, $2, $3, NOW() + make_interval(secs => $4))`,
    [sha256(token), kind, ip, seconds]);
  return token;
}

/** Código → ticket. Respuestas: { ticket } | { error: 'invalid' | 'blocked' | 'not_configured' } */
export async function login(code, ip) {
  await pool.query(`DELETE FROM admin_sessions WHERE expires_at < NOW()`);
  // los intentos fallidos no se borran solos (el bloqueo se levanta a mano); los correctos, tras 90 días
  await pool.query(`DELETE FROM admin_attempts WHERE ok AND created_at < NOW() - INTERVAL '90 days'`);
  if (await blocked(ip)) return { error: 'blocked' };
  const { rows } = await pool.query('SELECT code FROM admin_access WHERE id = 1');
  if (!rows.length) return { error: 'not_configured' };
  const ok = CODE_RE.test(code) && sameCode(code, rows[0].code);
  await pool.query('INSERT INTO admin_attempts (ip, ok) VALUES ($1, $2)', [ip, ok]);
  if (!ok) return { error: 'invalid' };
  return { ticket: await newToken('ticket', ip, TICKET_SECONDS) };
}

/** Ticket (un solo uso) → token de sesión */
export async function redeem(ticket, ip) {
  if (!ticket) return null;
  const { rowCount } = await pool.query(
    `DELETE FROM admin_sessions WHERE token_hash = $1 AND kind = 'ticket' AND expires_at > NOW()`, [sha256(String(ticket))]);
  if (!rowCount) return null;
  return newToken('session', ip, SESSION_HOURS * 3600);
}

/** Middleware: exige un token de sesión válido (y extiende su vencimiento: la sesión vence tras 8 h sin uso) */
export async function requireAdmin(req, res, next) {
  try {
    const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    const { rowCount } = await pool.query(
      `UPDATE admin_sessions SET expires_at = NOW() + make_interval(hours => $2)
        WHERE token_hash = $1 AND kind = 'session' AND expires_at > NOW()`, [sha256(token), SESSION_HOURS]);
    if (!rowCount) return res.status(401).json({ error: 'unauthorized' });
    req.adminToken = token;
    next();
  } catch (err) { next(err); }
}

export async function logout(token) {
  await pool.query('DELETE FROM admin_sessions WHERE token_hash = $1', [sha256(token)]);
}
