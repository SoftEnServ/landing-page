import express from 'express';
import { pool } from './db.js';
import { clientIp } from './visits.js';
import { login, logout, redeem, requireAdmin } from './admin-auth.js';

/** API del panel de administración: /api/admin/… (todo, salvo entrar, exige sesión). */
export const admin = express.Router();

// Las respuestas del panel no se guardan en cachés intermedias
admin.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// Código de 6 dígitos → ticket de un solo uso (60 s) para abrir el panel
admin.post('/login', async (req, res, next) => {
  try {
    const r = await login(String(req.body?.code ?? ''), clientIp(req));
    if (r.ticket) return res.json({ ticket: r.ticket });
    const status = r.error === 'blocked' ? 429 : r.error === 'not_configured' ? 503 : 401;
    res.status(status).json({ error: r.error });
  } catch (err) { next(err); }
});

// Ticket → sesión del panel
admin.post('/session', async (req, res, next) => {
  try {
    const token = await redeem(req.body?.ticket, clientIp(req));
    if (!token) return res.status(401).json({ error: 'invalid_ticket' });
    res.json({ token });
  } catch (err) { next(err); }
});

admin.use(requireAdmin);

admin.get('/me', (_req, res) => res.json({ ok: true }));

admin.post('/logout', async (req, res, next) => {
  try { await logout(req.adminToken); res.status(204).end(); } catch (err) { next(err); }
});

// ---------- Textos de contenido ----------

// Todos los campos editables, con su límite, descripción y texto en cada idioma
admin.get('/content', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT f.section, f.field, f.max_len, f.description,
              MAX(t.value) FILTER (WHERE t.lang = 'es') AS es,
              MAX(t.value) FILTER (WHERE t.lang = 'en') AS en,
              MAX(t.updated_at) AS updated_at
         FROM content_fields f
         LEFT JOIN content_texts t ON t.section = f.section AND t.field = f.field
        GROUP BY f.section, f.field, f.max_len, f.description
        ORDER BY array_position(ARRAY['hero','services','projects','about','contact','privacy']::text[], f.section::text), f.section, f.field`);
    res.json(rows);
  } catch (err) { next(err); }
});

// Cambiar un texto. Los límites los valida la base (mismo mensaje que al editar con SQL).
admin.put('/content/:section/:field/:lang', async (req, res, next) => {
  try {
    const { section, field, lang } = req.params;
    if (!['es', 'en'].includes(lang)) return res.status(400).json({ error: 'Idioma no válido' });
    const value = typeof req.body?.value === 'string' ? req.body.value.trim() : '';
    const { rowCount } = await pool.query(
      `INSERT INTO content_texts (section, field, lang, value)
       SELECT $1::text, $2::text, $3::text, $4::text
        WHERE EXISTS (SELECT 1 FROM content_fields WHERE section = $1::text AND field = $2::text)
       ON CONFLICT (section, field, lang) DO UPDATE SET value = EXCLUDED.value`,
      [section, field, lang, value]);
    if (!rowCount) return res.status(404).json({ error: 'Ese texto no existe' });
    res.json({ ok: true, value });
  } catch (err) {
    // Errores de validación de la base (largo, vacío): se devuelven tal cual al panel
    if (err.code === 'P0001' || err.code === '23514' || err.code === '22001') return res.status(400).json({ error: err.message });
    next(err);
  }
});

// ---------- Equipo (sección Nosotros) ----------

const NETWORKS = ['linkedin', 'github', 'gitlab', 'x', 'instagram', 'facebook', 'youtube', 'tiktok', 'whatsapp', 'behance', 'dribbble', 'web'];
/** Mensajes claros para las restricciones de la base */
const TEAM_ERRORS = {
  integrante_nombre_entre_1_y_80: 'El nombre debe tener entre 1 y 80 caracteres',
  integrante_email_formato_valido: 'El email no es válido',
  integrante_cargo_entre_1_y_80: 'El cargo debe tener entre 1 y 80 caracteres (en ambos idiomas)',
  integrante_frase_hasta_160: 'La frase puede tener hasta 160 caracteres',
  red_social_url_https: 'Cada red debe ser una dirección que empiece con https://',
  red_social_conocida: 'Red social no reconocida',
  team_member_links_member_id_network_key: 'Cada red social puede ir una sola vez por integrante',
  team_members_slug_key: 'Ya existe un integrante con ese nombre',
};
const teamError = (err) => TEAM_ERRORS[err.constraint] ?? (err.code === '22001' ? 'Un texto es demasiado largo' : null);

const slugify = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'integrante';

const TEAM_SQL = `
  SELECT m.id, m.slug, m.name, m.email, m.photo_url AS photo, m.sort_order, m.active,
         es.role AS role_es, en.role AS role_en, es.bio AS bio_es, en.bio AS bio_en,
         COALESCE((SELECT json_agg(json_build_object('network', l.network, 'url', l.url) ORDER BY l.sort_order, l.id)
                     FROM team_member_links l WHERE l.member_id = m.id), '[]') AS links
    FROM team_members m
    LEFT JOIN team_member_texts es ON es.member_id = m.id AND es.lang = 'es'
    LEFT JOIN team_member_texts en ON en.member_id = m.id AND en.lang = 'en'`;

// Todos los integrantes (también los ocultos), en el orden del carrusel
admin.get('/team', async (_req, res, next) => {
  try { res.json((await pool.query(`${TEAM_SQL} ORDER BY m.sort_order, m.id`)).rows); } catch (err) { next(err); }
});

// Nuevo integrante (queda al final y oculto, con foto genérica, hasta completar sus datos)
admin.post('/team', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    let slug = slugify(name);
    const taken = await client.query(`SELECT slug FROM team_members WHERE slug = $1 OR slug LIKE $1 || '-%'`, [slug]);
    if (taken.rows.length) slug = `${slug}-${taken.rows.length + 1}`;
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO team_members (slug, name, email, photo_url, sort_order, active)
       VALUES ($1, $2, $3, 'assets/equipo/sin-foto.svg', COALESCE((SELECT MAX(sort_order) + 1 FROM team_members), 1), FALSE)
       RETURNING id`, [slug, name, email]);
    await client.query(
      `INSERT INTO team_member_texts (member_id, lang, role) VALUES ($1, 'es', 'Cargo'), ($1, 'en', 'Role')`, [rows[0].id]);
    await client.query('COMMIT');
    res.status(201).json((await pool.query(`${TEAM_SQL} WHERE m.id = $1`, [rows[0].id])).rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = teamError(err);
    msg ? res.status(400).json({ error: msg }) : next(err);
  } finally { client.release(); }
});

// Orden del carrusel: lista de ids en el orden deseado
admin.put('/team/order', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
    await pool.query(
      `UPDATE team_members m SET sort_order = o.pos FROM unnest($1::int[]) WITH ORDINALITY AS o(id, pos) WHERE m.id = o.id`, [ids]);
    res.status(204).end();
  } catch (err) { next(err); }
});

// Guardar un integrante: datos, cargo y frase en ambos idiomas, visible y redes sociales (todo o nada)
admin.put('/team/:id', async (req, res, next) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  const links = Array.isArray(b.links) ? b.links : [];
  if (links.some((l) => !NETWORKS.includes(l?.network))) return res.status(400).json({ error: 'Red social no reconocida' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const upd = await client.query(
      `UPDATE team_members SET name = $2, email = $3, active = $4 WHERE id = $1`,
      [id, String(b.name ?? '').trim(), String(b.email ?? '').trim().toLowerCase(), b.active !== false]);
    if (!upd.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Ese integrante no existe' }); }
    for (const lang of ['es', 'en']) {
      const bio = String(b[`bio_${lang}`] ?? '').trim();
      await client.query(
        `INSERT INTO team_member_texts (member_id, lang, role, bio) VALUES ($1, $2, $3, $4)
         ON CONFLICT (member_id, lang) DO UPDATE SET role = EXCLUDED.role, bio = EXCLUDED.bio`,
        [id, lang, String(b[`role_${lang}`] ?? '').trim(), bio || null]);
    }
    await client.query('DELETE FROM team_member_links WHERE member_id = $1', [id]);
    for (const [i, l] of links.entries()) {
      await client.query(`INSERT INTO team_member_links (member_id, network, url, sort_order) VALUES ($1, $2, $3, $4)`,
        [id, l.network, String(l.url ?? '').trim(), i + 1]);
    }
    await client.query('COMMIT');
    res.json((await pool.query(`${TEAM_SQL} WHERE m.id = $1`, [id])).rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = teamError(err);
    msg ? res.status(400).json({ error: msg }) : next(err);
  } finally { client.release(); }
});

admin.delete('/team/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM team_members WHERE id = $1', [Number(req.params.id)]);
    rowCount ? res.status(204).end() : res.status(404).json({ error: 'Ese integrante no existe' });
  } catch (err) { next(err); }
});

// ---------- Foto de un integrante ----------

const PHOTO_TYPES = ['image/webp', 'image/jpeg', 'image/png'];
/** El contenido debe ser de verdad la imagen que dice ser (no basta el Content-Type) */
function looksLike(mime, buf) {
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/png') return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/webp') return buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}

// Subir o cambiar la foto: el cuerpo es la imagen tal cual (Content-Type: image/webp | image/jpeg | image/png)
admin.put('/team/:id/photo', express.raw({ type: PHOTO_TYPES, limit: '2mb' }), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const mime = String(req.get('content-type') ?? '').split(';')[0].trim();
    if (!PHOTO_TYPES.includes(mime) || !Buffer.isBuffer(req.body) || !req.body.length || !looksLike(mime, req.body)) {
      return res.status(400).json({ error: 'La foto debe ser una imagen JPG, PNG o WebP' });
    }
    const exists = await pool.query('SELECT 1 FROM team_members WHERE id = $1', [id]);
    if (!exists.rows.length) return res.status(404).json({ error: 'Ese integrante no existe' });
    await pool.query(
      `INSERT INTO team_member_photos (member_id, mime, data) VALUES ($1, $2, $3)
       ON CONFLICT (member_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = NOW()`, [id, mime, req.body]);
    const url = `/api/team/photo/${id}?v=${Date.now()}`;
    await pool.query('UPDATE team_members SET photo_url = $2 WHERE id = $1', [id, url]);
    res.json({ photo: url });
  } catch (err) { next(err); }
});

// Quitar la foto: vuelve la genérica
admin.delete('/team/:id/photo', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await pool.query('DELETE FROM team_member_photos WHERE member_id = $1', [id]);
    await pool.query(`UPDATE team_members SET photo_url = 'assets/equipo/sin-foto.svg' WHERE id = $1`, [id]);
    res.json({ photo: 'assets/equipo/sin-foto.svg' });
  } catch (err) { next(err); }
});


// ---------- Empresa: email de contacto y redes sociales (site_settings) ----------

const COMPANY_NETWORKS = ['linkedin', 'github', 'gitlab', 'x', 'instagram', 'facebook', 'youtube', 'tiktok', 'whatsapp', 'behance', 'dribbble', 'web'];
const SETTINGS_ERRORS = {
  contact_email_formato_valido: 'El email de contacto no es válido',
  red_empresa_url_https: 'Cada red debe ser una dirección que empiece con https://',
  red_empresa_conocida: 'Red social no reconocida',
  company_links_network_key: 'Cada red social puede ir una sola vez',
};

const settingsOf = async (db) => {
  const [s, l] = await Promise.all([
    db.query('SELECT contact_email, updated_at FROM site_settings WHERE id = 1'),
    db.query('SELECT network, url, visible FROM company_links ORDER BY sort_order, id'),
  ]);
  return { ...(s.rows[0] ?? {}), links: l.rows };
};

admin.get('/settings', async (_req, res, next) => {
  try { res.json(await settingsOf(pool)); } catch (err) { next(err); }
});

// Email de contacto y redes de la empresa (la lista completa, en orden; todo o nada)
admin.put('/settings', async (req, res, next) => {
  const links = Array.isArray(req.body?.links) ? req.body.links : [];
  if (links.some((l) => !COMPANY_NETWORKS.includes(l?.network))) return res.status(400).json({ error: 'Red social no reconocida' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE site_settings SET contact_email = $1 WHERE id = 1', [String(req.body?.contact_email ?? '').trim().toLowerCase()]);
    await client.query('DELETE FROM company_links');
    for (const [i, l] of links.entries()) {
      await client.query('INSERT INTO company_links (network, url, visible, sort_order) VALUES ($1, $2, $3, $4)',
        [l.network, String(l.url ?? '').trim(), l.visible !== false, i + 1]);
    }
    await client.query('COMMIT');
    res.json(await settingsOf(pool));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = SETTINGS_ERRORS[err.constraint];
    msg ? res.status(400).json({ error: msg }) : next(err);
  } finally { client.release(); }
});

// ---------- Servicios ----------

const SERVICE_ICONS = ['requirements', 'web', 'systems', 'integrations', 'mobile', 'data', 'cloud', 'support'];
const SERVICE_ERRORS = {
  service_title_1_a_60_caracteres: 'El título debe tener entre 1 y 60 caracteres (en ambos idiomas)',
  service_summary_1_a_200_caracteres: 'El resumen debe tener entre 1 y 200 caracteres (en ambos idiomas)',
  service_details_hasta_1500_caracteres: 'El detalle puede tener hasta 1500 caracteres',
  services_icon_check: 'Ícono no reconocido',
  services_slug_key: 'Ya existe un servicio con ese nombre',
};
const serviceError = (err) => SERVICE_ERRORS[err.constraint] ?? null;

const SERVICES_SQL = `
  SELECT s.id, s.slug, s.icon, s.sort_order, s.active,
         es.title AS title_es, en.title AS title_en, es.summary AS summary_es, en.summary AS summary_en,
         es.details AS details_es, en.details AS details_en
    FROM services s
    LEFT JOIN service_texts es ON es.service_id = s.id AND es.lang = 'es'
    LEFT JOIN service_texts en ON en.service_id = s.id AND en.lang = 'en'`;

admin.get('/services', async (_req, res, next) => {
  try { res.json((await pool.query(`${SERVICES_SQL} ORDER BY s.sort_order, s.id`)).rows); } catch (err) { next(err); }
});

// Nuevo servicio: queda al final y oculto hasta completar sus textos
admin.post('/services', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const title = String(req.body?.title ?? '').trim();
    let slug = slugify(title);
    const taken = await client.query(`SELECT slug FROM services WHERE slug = $1 OR slug LIKE $1 || '-%'`, [slug]);
    if (taken.rows.length) slug = `${slug}-${taken.rows.length + 1}`;
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO services (slug, icon, sort_order, active)
       VALUES ($1, 'support', COALESCE((SELECT MAX(sort_order) + 1 FROM services), 1), FALSE) RETURNING id`, [slug]);
    await client.query(
      `INSERT INTO service_texts (service_id, lang, title, summary) VALUES ($1, 'es', $2, 'Resumen del servicio'), ($1, 'en', $2, 'Service summary')`,
      [rows[0].id, title]);
    await client.query('COMMIT');
    res.status(201).json((await pool.query(`${SERVICES_SQL} WHERE s.id = $1`, [rows[0].id])).rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = serviceError(err);
    msg ? res.status(400).json({ error: msg }) : next(err);
  } finally { client.release(); }
});

admin.put('/services/order', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
    await pool.query(
      `UPDATE services s SET sort_order = o.pos FROM unnest($1::int[]) WITH ORDINALITY AS o(id, pos) WHERE s.id = o.id`, [ids]);
    res.status(204).end();
  } catch (err) { next(err); }
});

// Guardar un servicio: ícono, visible, y título / resumen / detalle en ambos idiomas (todo o nada)
admin.put('/services/:id', async (req, res, next) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  if (!SERVICE_ICONS.includes(b.icon)) return res.status(400).json({ error: 'Ícono no reconocido' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const upd = await client.query('UPDATE services SET icon = $2, active = $3 WHERE id = $1', [id, b.icon, b.active !== false]);
    if (!upd.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Ese servicio no existe' }); }
    for (const lang of ['es', 'en']) {
      const details = String(b[`details_${lang}`] ?? '').trim();
      await client.query(
        `INSERT INTO service_texts (service_id, lang, title, summary, details) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (service_id, lang) DO UPDATE SET title = EXCLUDED.title, summary = EXCLUDED.summary, details = EXCLUDED.details`,
        [id, lang, String(b[`title_${lang}`] ?? '').trim(), String(b[`summary_${lang}`] ?? '').trim(), details || null]);
    }
    await client.query('COMMIT');
    res.json((await pool.query(`${SERVICES_SQL} WHERE s.id = $1`, [id])).rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = serviceError(err);
    msg ? res.status(400).json({ error: msg }) : next(err);
  } finally { client.release(); }
});

admin.delete('/services/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM services WHERE id = $1', [Number(req.params.id)]);
    rowCount ? res.status(204).end() : res.status(404).json({ error: 'Ese servicio no existe' });
  } catch (err) { next(err); }
});

// ---------- Política de privacidad ----------

// Versión, fecha y secciones (cada una en español e inglés, emparejadas por su orden)
const privacyOf = async (db) => {
  const [s, rows] = await Promise.all([
    db.query(`SELECT privacy_version AS version, privacy_updated_on::text AS updated_on FROM site_settings WHERE id = 1`),
    db.query('SELECT lang, sort_order, heading, body FROM privacy_sections ORDER BY sort_order, lang'),
  ]);
  const map = new Map();
  for (const r of rows.rows) {
    if (!map.has(r.sort_order)) map.set(r.sort_order, { es: { heading: '', body: '' }, en: { heading: '', body: '' } });
    map.get(r.sort_order)[r.lang] = { heading: r.heading, body: r.body };
  }
  return { ...s.rows[0], sections: [...map.values()] };
};

admin.get('/privacy', async (_req, res, next) => {
  try { res.json(await privacyOf(pool)); } catch (err) { next(err); }
});

// Guarda toda la política (secciones en orden, versión y fecha). Todo o nada.
admin.put('/privacy', async (req, res, next) => {
  const b = req.body ?? {};
  const sections = Array.isArray(b.sections) ? b.sections : [];
  const version = String(b.version ?? '').trim();
  const updated = String(b.updated_on ?? '').trim();
  if (!version || version.length > 20) return res.status(400).json({ error: 'La versión es obligatoria (hasta 20 caracteres)' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(updated)) return res.status(400).json({ error: 'La fecha no es válida' });
  if (!sections.length) return res.status(400).json({ error: 'La política debe tener al menos una sección' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE site_settings SET privacy_version = $1, privacy_updated_on = $2 WHERE id = 1', [version, updated]);
    await client.query('DELETE FROM privacy_sections');
    for (const [i, sec] of sections.entries()) {
      for (const lang of ['es', 'en']) {
        const heading = String(sec?.[lang]?.heading ?? '').trim();
        const body = String(sec?.[lang]?.body ?? '').trim();
        if (!heading) throw Object.assign(new Error(), { userMsg: `La sección ${i + 1} no tiene título (${lang === 'es' ? 'español' : 'inglés'})` });
        await client.query('INSERT INTO privacy_sections (lang, sort_order, heading, body) VALUES ($1, $2, $3, $4)', [lang, i + 1, heading, body]);
      }
    }
    await client.query('COMMIT');
    res.json(await privacyOf(pool));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.userMsg) return res.status(400).json({ error: err.userMsg });
    if (err.constraint === 'privacidad_texto_entre_1_y_3000') return res.status(400).json({ error: 'Cada texto debe tener entre 1 y 3000 caracteres' });
    if (err.code === '22001') return res.status(400).json({ error: 'Un título es demasiado largo (máximo 120 caracteres)' });
    next(err);
  } finally { client.release(); }
});

// ---------- Proyectos ----------

const PROJECT_STATUS = ['planificado', 'en_progreso', 'completado'];
const PROJECT_CLIENT = ['empresa', 'persona'];
const PROJECT_ERRORS = {
  project_translation_title_hasta_160: 'El título en español puede tener hasta 160 caracteres',
  project_translation_summary_hasta_300: 'El resumen en español puede tener hasta 300 caracteres',
  project_translation_category_hasta_60: 'La categoría en español puede tener hasta 60 caracteres',
  projects_slug_key: 'Ya existe un proyecto con ese nombre',
  projects_progress_check: 'El avance debe estar entre 0 y 100',
};
const PROJECTS_SQL = `
  SELECT id, slug, active, featured, sort_order, status, progress, client, technologies, repo_url, demo_url,
         title AS title_en, summary AS summary_en, category AS category_en,
         COALESCE(translations->'es'->>'title', '') AS title_es, COALESCE(translations->'es'->>'summary', '') AS summary_es,
         COALESCE(translations->'es'->>'category', '') AS category_es
    FROM projects`;

admin.get('/projects', async (_req, res, next) => {
  try { res.json((await pool.query(`${PROJECTS_SQL} ORDER BY sort_order, id`)).rows); } catch (err) { next(err); }
});

// Nuevo proyecto: queda al final y oculto hasta completarlo
admin.post('/projects', async (req, res, next) => {
  try {
    const title = String(req.body?.title ?? '').trim();
    if (!title || title.length > 160) return res.status(400).json({ error: 'El nombre debe tener entre 1 y 160 caracteres' });
    let slug = slugify(title);
    const taken = await pool.query(`SELECT 1 FROM projects WHERE slug = $1 OR slug LIKE $1 || '-%'`, [slug]);
    if (taken.rows.length) slug = `${slug}-${taken.rows.length + 1}`;
    const { rows } = await pool.query(
      `INSERT INTO projects (slug, title, summary, category, active, sort_order, translations)
       VALUES ($1, $2::text, $2::text, 'Web', FALSE, COALESCE((SELECT MAX(sort_order) + 1 FROM projects), 1),
               jsonb_build_object('es', jsonb_build_object('title', $2::text, 'summary', $2::text, 'category', 'Web')))
       RETURNING id`, [slug, title]);
    res.status(201).json((await pool.query(`${PROJECTS_SQL} WHERE id = $1`, [rows[0].id])).rows[0]);
  } catch (err) { next(err); }
});

admin.put('/projects/order', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
    await pool.query(`UPDATE projects p SET sort_order = o.pos FROM unnest($1::int[]) WITH ORDINALITY AS o(id, pos) WHERE p.id = o.id`, [ids]);
    res.status(204).end();
  } catch (err) { next(err); }
});

admin.put('/projects/:id', async (req, res, next) => {
  try {
    const b = req.body ?? {};
    const str = (k) => String(b[k] ?? '').trim();
    const need = { title_en: 'El título en inglés', summary_en: 'El resumen en inglés', category_en: 'La categoría en inglés',
                   title_es: 'El título en español', summary_es: 'El resumen en español', category_es: 'La categoría en español' };
    for (const [k, label] of Object.entries(need)) if (!str(k)) return res.status(400).json({ error: `${label} no puede quedar vacío` });
    if (!PROJECT_STATUS.includes(b.status)) return res.status(400).json({ error: 'Estado no válido' });
    if (!PROJECT_CLIENT.includes(b.client)) return res.status(400).json({ error: 'Tipo de cliente no válido' });
    const progress = Number(b.progress);
    if (!Number.isInteger(progress) || progress < 0 || progress > 100) return res.status(400).json({ error: 'El avance debe ser un número entero entre 0 y 100' });
    const url = (k) => { const v = str(k); return v || null; };
    for (const k of ['repo_url', 'demo_url']) if (url(k) && !/^https:\/\/\S+$/.test(url(k)))
      return res.status(400).json({ error: `${k === 'repo_url' ? 'El repositorio' : 'La demo'} debe ser una dirección que empiece con https://` });
    const tech = (Array.isArray(b.technologies) ? b.technologies : String(b.technologies ?? '').split(','))
      .map((t) => String(t).trim()).filter(Boolean).slice(0, 20);
    const { rowCount } = await pool.query(
      `UPDATE projects SET title = $2, summary = $3, category = $4,
              translations = jsonb_set(translations, '{es}', jsonb_build_object('title', $5::text, 'summary', $6::text, 'category', $7::text)),
              status = $8, progress = $9, client = $10, technologies = $11, repo_url = $12, demo_url = $13,
              featured = $14, active = $15
        WHERE id = $1`,
      [Number(req.params.id), str('title_en'), str('summary_en'), str('category_en'), str('title_es'), str('summary_es'), str('category_es'),
       b.status, progress, b.client, tech, url('repo_url'), url('demo_url'), b.featured === true, b.active !== false]);
    if (!rowCount) return res.status(404).json({ error: 'Ese proyecto no existe' });
    res.json((await pool.query(`${PROJECTS_SQL} WHERE id = $1`, [Number(req.params.id)])).rows[0]);
  } catch (err) {
    const msg = PROJECT_ERRORS[err.constraint] ?? (err.code === '22001' ? 'Un texto es demasiado largo (título 160, resumen 300, categoría 60)' : null);
    msg ? res.status(400).json({ error: msg }) : next(err);
  }
});

admin.delete('/projects/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM projects WHERE id = $1', [Number(req.params.id)]);
    rowCount ? res.status(204).end() : res.status(404).json({ error: 'Ese proyecto no existe' });
  } catch (err) { next(err); }
});

// ---------- Mensajes del formulario ----------

admin.get('/messages', async (req, res, next) => {
  try {
    const unread = req.query.filter === 'unread';
    const [list, counts] = await Promise.all([
      pool.query(
        `SELECT id, created_at, email, message, lang, status, notified_to, consent_at, privacy_version, read_at
           FROM contact_requests ${unread ? 'WHERE read_at IS NULL' : ''} ORDER BY created_at DESC LIMIT 500`),
      pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE read_at IS NULL)::int AS unread FROM contact_requests`),
    ]);
    res.json({ ...counts.rows[0], messages: list.rows });
  } catch (err) { next(err); }
});

admin.put('/messages/:id/read', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE contact_requests SET read_at = CASE WHEN $2 THEN COALESCE(read_at, NOW()) ELSE NULL END WHERE id = $1 RETURNING read_at`,
      [Number(req.params.id), req.body?.read !== false]);
    rows.length ? res.json(rows[0]) : res.status(404).json({ error: 'Ese mensaje no existe' });
  } catch (err) { next(err); }
});

// Eliminar un mensaje (p. ej. si la persona pide la supresión de sus datos)
admin.delete('/messages/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM contact_requests WHERE id = $1', [Number(req.params.id)]);
    rowCount ? res.status(204).end() : res.status(404).json({ error: 'Ese mensaje no existe' });
  } catch (err) { next(err); }
});

// ---------- Visitas ----------

admin.get('/visits', async (_req, res, next) => {
  try {
    const [totals, byDay, byCountry, refs, latest] = await Promise.all([
      pool.query(`SELECT
          COUNT(*) FILTER (WHERE created_at >= date_trunc('day', NOW()))::int AS today,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')::int AS week,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '30 days')::int AS month,
          COUNT(*)::int AS total,
          COUNT(DISTINCT ip) FILTER (WHERE created_at > NOW() - INTERVAL '30 days')::int AS visitors_month,
          MIN(created_at) AS since
        FROM visits`),
      // últimos 30 días, incluidos los días sin visitas
      pool.query(`SELECT d::date::text AS day, COUNT(v.id)::int AS visits
          FROM generate_series(date_trunc('day', NOW()) - INTERVAL '29 days', date_trunc('day', NOW()), INTERVAL '1 day') d
          LEFT JOIN visits v ON v.created_at >= d AND v.created_at < d + INTERVAL '1 day'
         GROUP BY d ORDER BY d`),
      pool.query(`SELECT COALESCE(country, '??') AS country, COUNT(*)::int AS visits, COUNT(DISTINCT ip)::int AS visitors
          FROM visits WHERE created_at > NOW() - INTERVAL '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 15`),
      pool.query(`SELECT COALESCE(NULLIF(split_part(referrer, '/', 3), ''), '(directo)') AS source, COUNT(*)::int AS visits
          FROM visits WHERE created_at > NOW() - INTERVAL '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
      pool.query(`SELECT created_at, host(ip) AS ip, country, region, city, path, referrer, lang, user_agent
          FROM visits ORDER BY created_at DESC LIMIT 50`),
    ]);
    res.json({ totals: totals.rows[0], byDay: byDay.rows, byCountry: byCountry.rows, sources: refs.rows, latest: latest.rows,
               retentionDays: Math.max(1, Number(process.env.VISITS_RETENTION_DAYS) || 365) });
  } catch (err) { next(err); }
});
