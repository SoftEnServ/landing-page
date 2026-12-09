import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { migrate } from './migrate.js';
import { sendContactMail } from './mailer.js';
import { clientIp, geoOf, isBot, purgeExpired } from './visits.js';
import { admin } from './admin-routes.js';
import { seedCodeFromEnv } from './admin-auth.js';

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '100kb' }));

const STATUSES = ['planificado', 'en_progreso', 'completado'];
const LANGS = ['en', 'es'];
const langOf = (req) => (LANGS.includes(req.query.lang) ? req.query.lang : 'en');

// Texto traducido con respaldo al texto base (inglés)
const I18N_COLS = `COALESCE(translations->$1->>'title', title)       AS title,
                   COALESCE(translations->$1->>'summary', summary)   AS summary,
                   COALESCE(translations->$1->>'category', category) AS category`;

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok' });
  } catch {
    res.status(503).json({ status: 'error', db: 'unavailable' });
  }
});

// Lista de proyectos. Opcionales: ?lang=en|es&status=en_progreso&category=Web&featured=true
app.get('/api/projects', async (req, res, next) => {
  try {
    const where = ['active']; // los proyectos ocultos (panel) no se muestran
    const params = [langOf(req)];
    const { status, category, featured } = req.query;
    if (status && STATUSES.includes(status)) { params.push(status); where.push(`status = $${params.length}`); }
    if (category) { params.push(category); where.push(`category = $${params.length}`); }
    if (featured === 'true') where.push('featured = TRUE');

    const sql = `SELECT id, slug, ${I18N_COLS}, status, progress, client,
                        technologies, image_url, repo_url, demo_url, featured, started_at
                 FROM projects WHERE ${where.join(' AND ')}
                 ORDER BY sort_order, id`; // el orden del panel (Proyectos)
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (err) { next(err); }
});

app.get('/api/projects/:slug', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT *, ${I18N_COLS} FROM projects WHERE slug = $2 AND active`, [langOf(req), req.params.slug]);
    if (!rows.length) return res.status(404).json({ error: 'Proyecto no encontrado' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// Contenido de la página en un idioma: textos (títulos, subtítulos y bajadas), servicios y email de contacto.
// Si a un texto le falta la traducción pedida, se usa la versión en inglés.
app.get('/api/content', async (req, res, next) => {
  try {
    const lang = langOf(req);
    const [texts, services, settings, team, links] = await Promise.all([
      pool.query(
        `SELECT f.section, f.field, COALESCE(t.value, en.value) AS value
           FROM content_fields f
           LEFT JOIN content_texts t  ON t.section = f.section  AND t.field = f.field  AND t.lang = $1
           LEFT JOIN content_texts en ON en.section = f.section AND en.field = f.field AND en.lang = 'en'
          ORDER BY f.section, f.field`, [lang]),
      pool.query(
        `SELECT s.slug, s.icon,
                COALESCE(t.title, en.title) AS title, COALESCE(t.summary, en.summary) AS summary,
                COALESCE(t.details, en.details) AS details
           FROM services s
           LEFT JOIN service_texts t  ON t.service_id = s.id  AND t.lang = $1
           LEFT JOIN service_texts en ON en.service_id = s.id AND en.lang = 'en'
          WHERE s.active
          ORDER BY s.sort_order, s.id`, [lang]),
      pool.query('SELECT contact_email FROM site_settings WHERE id = 1'),
      pool.query(
        `SELECT m.slug, m.name, m.photo_url AS photo, m.email,
                COALESCE(t.role, en.role) AS role, COALESCE(t.bio, en.bio) AS bio,
                COALESCE((SELECT json_agg(json_build_object('network', l.network, 'url', l.url) ORDER BY l.sort_order, l.id)
                            FROM team_member_links l WHERE l.member_id = m.id), '[]') AS links
           FROM team_members m
           LEFT JOIN team_member_texts t  ON t.member_id = m.id  AND t.lang = $1
           LEFT JOIN team_member_texts en ON en.member_id = m.id AND en.lang = 'en'
          WHERE m.active
          ORDER BY m.sort_order, m.id`, [lang]),
      // redes de la empresa visibles, en orden (íconos al pie del Inicio)
      pool.query('SELECT network, url FROM company_links WHERE visible ORDER BY sort_order, id'),
    ]);
    const sections = {};
    for (const { section, field, value } of texts.rows) {
      if (value != null) (sections[section] ??= {})[field] = value;
    }
    res.json({ lang, texts: sections, services: services.rows, team: team.rows, contactEmail: settings.rows[0]?.contact_email ?? null,
      social: links.rows });
  } catch (err) { next(err); }
});

// Política de privacidad en un idioma: versión, fecha y secciones ({email} = email de contacto)
app.get('/api/privacy', async (req, res, next) => {
  try {
    const lang = langOf(req);
    const [settings, sections] = await Promise.all([
      pool.query('SELECT contact_email, privacy_version, privacy_updated_on::text AS updated FROM site_settings WHERE id = 1'),
      pool.query(
        `SELECT heading, body FROM privacy_sections
          WHERE lang = (CASE WHEN EXISTS (SELECT 1 FROM privacy_sections WHERE lang = $1) THEN $1 ELSE 'en' END)
          ORDER BY sort_order`, [lang]),
    ]);
    const s = settings.rows[0] ?? {};
    const email = s.contact_email ?? '';
    res.json({
      version: s.privacy_version ?? null, updatedOn: s.updated ?? null,
      sections: sections.rows.map((r) => ({ heading: r.heading, body: r.body.replaceAll('{email}', email) })),
    });
  } catch (err) { next(err); }
});

// Registro de una visita (la página la envía una vez por sesión del navegador).
// Una misma IP cuenta como una visita cada 30 minutos; los robots conocidos no se registran.
app.post('/api/visit', async (req, res, next) => {
  try {
    const ua = String(req.get('user-agent') ?? '').slice(0, 300);
    const ip = clientIp(req);
    if (!ip || isBot(ua)) return res.status(204).end();
    const path = String(req.body?.path ?? '/').slice(0, 200) || '/';
    const referrer = String(req.body?.referrer ?? '').slice(0, 300) || null;
    const lang = LANGS.includes(req.body?.lang) ? req.body.lang : null;
    const { country, region, city } = geoOf(req, ip);
    await pool.query(
      `INSERT INTO visits (ip, country, region, city, path, referrer, lang, user_agent)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8
        WHERE NOT EXISTS (SELECT 1 FROM visits WHERE ip = $1 AND created_at > NOW() - INTERVAL '30 minutes')`,
      [ip, country, region, city, path, referrer, lang, ua || null]);
    res.status(204).end();
  } catch (err) { next(err); }
});

/** Email al que llegan los mensajes: el de la base de datos o, si no hay, el de la configuración (MAIL_TO). */
async function contactEmail() {
  const { rows } = await pool.query('SELECT contact_email FROM site_settings WHERE id = 1');
  return rows[0]?.contact_email || process.env.MAIL_TO || 'contact@softenserv.cl';
}

// Formato de email: usuario@dominio.ext (extensión de al menos 2 letras). Igual que en el formulario.
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;

// Formulario de contacto: solo email y mensaje
app.post('/api/contact', async (req, res, next) => {
  try {
    const email = String(req.body?.email ?? '').trim();
    const message = String(req.body?.message ?? '').trim();
    const lang = LANGS.includes(req.body?.lang) ? req.body.lang : null;
    const consent = req.body?.consent === true;
    const errors = {};
    if (!EMAIL_RE.test(email) || email.length > 160) errors.email = 'Correo no válido';
    if (message.length < 10 || message.length > 5000) errors.message = 'El mensaje debe tener entre 10 y 5000 caracteres';
    if (!consent) errors.consent = 'Debe aceptar la política de privacidad';
    if (Object.keys(errors).length) return res.status(400).json({ errors });

    // 1) Queda registrado siempre, aunque después falle el correo
    const { rows } = await pool.query(
      `INSERT INTO contact_requests (email, message, lang, consent_at, privacy_version)
       VALUES ($1, $2, $3, NOW(), (SELECT privacy_version FROM site_settings WHERE id = 1)) RETURNING id, created_at`,
      [email, message, lang]
    );
    const id = rows[0].id;

    // 2) Aviso por correo al email de contacto configurado en la base de datos
    const to = await contactEmail();
    let status = 'nuevo';
    try {
      if (await sendContactMail({ id, email, message, to })) status = 'enviado';
    } catch (err) {
      status = 'error_envio';
      console.error(`No se pudo enviar el correo de la solicitud #${id}:`, err.message);
    }
    await pool.query('UPDATE contact_requests SET status = $1, notified_to = $2 WHERE id = $3',
      [status, status === 'nuevo' ? null : to, id]);

    res.status(201).json({ ok: true, id });
  } catch (err) { next(err); }
});

// Foto de un integrante subida desde el panel (la dirección lleva ?v=… y cambia con cada foto: se puede guardar
// en caché sin vencimiento)
app.get('/api/team/photo/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT mime, data FROM team_member_photos WHERE member_id = $1', [Number(req.params.id)]);
    if (!rows.length) return res.status(404).end();
    res.set({ 'Content-Type': rows[0].mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    res.send(rows[0].data);
  } catch (err) { next(err); }
});

// Panel de administración
app.use('/api/admin', admin);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

const port = Number(process.env.PORT || 3000);
try {
  await migrate();
  await seedCodeFromEnv();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
// Datos vencidos (visitas y mensajes, ver visits.js) se borran al iniciar y una vez al día
purgeExpired();
setInterval(purgeExpired, 24 * 60 * 60 * 1000).unref();
app.listen(port, () => console.log(`API SoftEnServ escuchando en :${port}`));
