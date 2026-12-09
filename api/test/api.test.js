// Pruebas de la API contra una base de datos PostgreSQL real (la crea el flujo de GitHub Actions
// con db/init, igual que Docker). Levantan la API en un puerto propio y prueban sus respuestas.
// Uso local: con la base disponible (variables DB_*), `npm test`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from '../src/db.js';

const PORT = Number(process.env.TEST_PORT || 3999);
const BASE = `http://localhost:${PORT}`;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let api;
let log = '';

before(async () => {
  // Sin SMTP: los mensajes se guardan pero no se envían por correo
  api = spawn(process.execPath, ['src/index.js'], {
    cwd: root, env: { ...process.env, PORT: String(PORT), SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' },
  });
  api.stdout.on('data', (d) => (log += d));
  api.stderr.on('data', (d) => (log += d));
  // Esperar a que responda (incluye aplicar las migraciones)
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* aún no arranca */ }
    if (api.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`La API no arrancó:\n${log}`);
});

after(async () => { api?.kill(); await pool.end(); if (process.env.SHOW_API_LOG) console.log(log); });

const getJson = async (url, init) => {
  const r = await fetch(BASE + url, init);
  return { status: r.status, body: await r.json() };
};
const rejects = (sql, re) => assert.rejects(pool.query(sql), re);
const postContact = (body) => getJson('/api/contact', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('health: la API y la base de datos responden', async () => {
  const { status, body } = await getJson('/api/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok', db: 'ok' });
});

test('proyectos en español: los 6, ordenados, con su texto en español', async () => {
  const { status, body } = await getJson('/api/projects?lang=es');
  assert.equal(status, 200);
  assert.equal(body.length, 6);
  assert.deepEqual(body.map((p) => p.slug), [
    'customer-portal', 'inventory-system', 'scheduling-professionals',
    'erp-integration', 'reports-dashboard', 'entrepreneur-website',
  ]);
  assert.equal(body[0].title, 'Portal de clientes');
  assert.equal(body[1].category, 'Sistemas');
});

test('proyectos en inglés: el texto base en inglés', async () => {
  const { body } = await getJson('/api/projects?lang=en');
  assert.equal(body[0].title, 'Customer portal');
  assert.equal(body[1].category, 'Systems');
  assert.equal(body[2].summary, 'Online appointment booking with automatic email reminders.');
});

test('idioma desconocido: se usa inglés', async () => {
  const { body } = await getJson('/api/projects?lang=fr');
  assert.equal(body[0].title, 'Customer portal');
});

test('un proyecto por su slug, y 404 si no existe', async () => {
  const ok = await getJson('/api/projects/scheduling-professionals?lang=es');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.title, 'Agenda para profesionales');
  const missing = await getJson('/api/projects/no-existe');
  assert.equal(missing.status, 404);
});

test('contacto: rechaza un email inválido y un mensaje muy corto', async () => {
  const { status, body } = await postContact({ email: 'no-es-un-email', message: 'corto' });
  assert.equal(status, 400);
  assert.ok(body.errors.email);
  assert.ok(body.errors.message);
});

test('contacto: rechaza un email sin extensión válida', async () => {
  const { status } = await postContact({ email: 'ana@empresa', message: 'Necesito un sistema de reservas.', consent: true });
  assert.equal(status, 400);
});

test('contacto: sin aceptar la política de privacidad no se guarda', async () => {
  const msg = { email: 'sin-consentimiento@empresa.cl', message: 'Necesito un sistema de reservas.' };
  for (const consent of [undefined, false, 'true']) {
    const { status, body } = await postContact({ ...msg, consent });
    assert.equal(status, 400);
    assert.ok(body.errors.consent);
  }
  const { rows } = await pool.query("SELECT 1 FROM contact_requests WHERE email = 'sin-consentimiento@empresa.cl'");
  assert.equal(rows.length, 0);
});

test('contacto: guarda un mensaje válido con su idioma y el consentimiento', async () => {
  const { status, body } = await postContact({ email: '  ana@empresa.cl ', message: 'Necesito un sistema de reservas para mi consulta.', lang: 'es', consent: true });
  assert.equal(status, 201);
  assert.equal(body.ok, true);
  assert.ok(Number.isInteger(body.id));
  const { rows } = await pool.query('SELECT email, message, lang, status FROM contact_requests WHERE id = $1', [body.id]);
  assert.deepEqual(rows[0], { email: 'ana@empresa.cl', message: 'Necesito un sistema de reservas para mi consulta.', lang: 'es', status: 'nuevo' });
  const c = await pool.query('SELECT consent_at IS NOT NULL AS ok, privacy_version FROM contact_requests WHERE id = $1', [body.id]);
  assert.deepEqual(c.rows[0], { ok: true, privacy_version: '1.1' });
});

// ---------- Visitas ----------

const postVisit = (body, headers = {}) => fetch(BASE + '/api/visit', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0', ...headers },
  body: JSON.stringify(body),
});

test('visitas: registra la IP (la que informa nginx), el país y la página; una vez cada 30 minutos', async () => {
  await pool.query("DELETE FROM visits WHERE ip IN ('200.27.0.1', '8.8.8.8')");
  const r = await postVisit({ path: '/contact', lang: 'es', referrer: 'https://www.google.com/' }, { 'X-Real-IP': '200.27.0.1' });
  assert.equal(r.status, 204);
  await postVisit({ path: '/' }, { 'X-Real-IP': '200.27.0.1' }); // la misma persona, al rato: no se repite
  const { rows } = await pool.query("SELECT host(ip) AS ip, country, path, lang, referrer FROM visits WHERE ip = '200.27.0.1'");
  assert.deepEqual(rows, [{ ip: '200.27.0.1', country: 'CL', path: '/contact', lang: 'es', referrer: 'https://www.google.com/' }]);
});

test('visitas: sin TRUST_CLOUDFLARE no se cree en los encabezados de Cloudflare; los robots no cuentan', async () => {
  await postVisit({ path: '/' }, { 'X-Real-IP': '8.8.8.8', 'CF-Connecting-IP': '200.27.0.9', 'CF-IPCountry': 'AR', 'CF-IPCity': 'Rosario' });
  const { rows } = await pool.query("SELECT host(ip) AS ip, country, city FROM visits WHERE ip IN ('8.8.8.8', '200.27.0.9')");
  assert.deepEqual(rows, [{ ip: '8.8.8.8', country: 'US', city: null }]);
  await pool.query("DELETE FROM visits WHERE ip = '1.1.1.1'");
  await postVisit({ path: '/' }, { 'X-Real-IP': '1.1.1.1', 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' });
  assert.equal((await pool.query("SELECT 1 FROM visits WHERE ip = '1.1.1.1'")).rows.length, 0);
});

test('visitas: las vistas por país y por día', async () => {
  const pais = await pool.query("SELECT visitas::int FROM visitas_por_pais WHERE pais = 'CL'");
  assert.ok(pais.rows[0].visitas >= 1);
  const dia = await pool.query('SELECT dia, visitas::int FROM visitas_por_dia LIMIT 1');
  assert.ok(dia.rows[0].visitas >= 1);
});

// ---------- Privacidad y equipo ----------

test('privacidad: versión, fecha y secciones con el email de contacto, en cada idioma', async () => {
  const es = await getJson('/api/privacy?lang=es');
  assert.equal(es.status, 200);
  assert.equal(es.body.version, '1.1');
  assert.match(es.body.updatedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(es.body.sections.length, 8);
  assert.equal(es.body.sections[0].heading, 'Quién es responsable de tus datos');
  assert.ok(es.body.sections[0].body.startsWith('Software Engineering Services (nombre de fantasía SoftEnServ), RUT'));
  assert.ok(!JSON.stringify(es.body).includes('SES'));
  assert.ok(es.body.sections[0].body.includes('contact@softenserv.cl'));
  assert.ok(!JSON.stringify(es.body).includes('{email}'));
  const en = await getJson('/api/privacy?lang=en');
  assert.equal(en.body.sections[5].heading, 'Your rights');
});

test('nosotros: 4 integrantes con cargo, foto, email @softenserv.cl y redes', async () => {
  const { body } = await getJson('/api/content?lang=es');
  assert.equal(body.team.length, 4);
  for (const m of body.team) {
    assert.match(m.email, /^[a-z]+@softenserv\.cl$/);
    assert.ok(m.role && m.photo && m.name);
    assert.equal(m.links[0].network, 'linkedin');
  }
  assert.equal(body.team[0].role, 'Directora y analista de requerimientos');
  assert.equal(body.texts.about.eyebrow, 'Nosotros');
  const en = await getJson('/api/content?lang=en');
  assert.equal(en.body.team[0].role, 'Director & requirements analyst');
  assert.equal(en.body.texts.about.eyebrow, 'About us');
});

test('límites: equipo y privacidad', async () => {
  await rejects("UPDATE team_member_texts SET role = repeat('x', 81) WHERE lang = 'es'", /integrante_cargo_entre_1_y_80|value too long/);
  await rejects("UPDATE team_members SET email = 'sin-arroba'", /integrante_email_formato_valido/);
  await rejects("UPDATE team_member_links SET url = 'http://inseguro.cl'", /red_social_url_https/);
  await rejects("UPDATE team_member_links SET network = 'myspace'", /red_social_conocida/);
  await rejects("UPDATE privacy_sections SET body = '' WHERE sort_order = 1", /privacidad_texto_entre_1_y_3000/);
});

// ---------- Contenido de la página ----------

test('contenido en español: textos de cada sección, servicios y email', async () => {
  const { status, body } = await getJson('/api/content?lang=es');
  assert.equal(status, 200);
  assert.equal(body.texts.hero.eyebrow, 'Desarrollo y Sistemas a medida');
  assert.equal(body.texts.hero.titleHl, 'soluciones que funcionan');
  assert.equal(body.texts.services.eyebrow, 'Servicios');
  assert.equal(body.texts.projects.title, 'Conócenos por las soluciones que construimos.');
  assert.equal(body.texts.contact.perk2, 'Para empresas y personas');
  assert.deepEqual(body.services.map((s) => s.icon), ['requirements', 'web', 'systems', 'integrations']);
  assert.equal(body.services[0].title, 'Levantamiento de requerimientos');
  assert.equal(body.contactEmail, 'contact@softenserv.cl');
});

test('contenido en inglés', async () => {
  const { body } = await getJson('/api/content?lang=en');
  assert.equal(body.texts.hero.eyebrow, 'Custom Development and Systems');
  assert.equal(body.services[3].title, 'Integrations & APIs');
});

test('un cambio en la base se ve en la API, y un servicio inactivo no se muestra', async () => {
  await pool.query("UPDATE content_texts SET value = 'Hecho a tu medida' WHERE section = 'hero' AND field = 'eyebrow' AND lang = 'es'");
  await pool.query("UPDATE services SET active = FALSE WHERE slug = 'integrations'");
  try {
    const { body } = await getJson('/api/content?lang=es');
    assert.equal(body.texts.hero.eyebrow, 'Hecho a tu medida');
    assert.equal(body.services.length, 3);
  } finally {
    await pool.query("UPDATE content_texts SET value = 'Desarrollo y Sistemas a medida' WHERE section = 'hero' AND field = 'eyebrow' AND lang = 'es'");
    await pool.query("UPDATE services SET active = TRUE WHERE slug = 'integrations'");
  }
});

test('el email de contacto sale de la base de datos', async () => {
  await pool.query("UPDATE site_settings SET contact_email = 'ventas@softenserv.cl'");
  try {
    const { body } = await getJson('/api/content?lang=es');
    assert.equal(body.contactEmail, 'ventas@softenserv.cl');
  } finally {
    await pool.query("UPDATE site_settings SET contact_email = 'contact@softenserv.cl'");
  }
});

// ---------- Límites de largo (los hace respetar la base de datos) ----------


test('límites: textos de contenido demasiado largos o vacíos', async () => {
  await rejects("UPDATE content_texts SET value = repeat('x', 61) WHERE section = 'hero' AND field = 'eyebrow' AND lang = 'es'", /el máximo es 60/);
  await rejects("UPDATE content_texts SET value = '  ' WHERE section = 'hero' AND field = 'lead' AND lang = 'en'", /no puede quedar vacío/);
  await rejects("UPDATE content_fields SET max_len = 5 WHERE section = 'hero' AND field = 'lead'", /acórtalos antes de bajar el máximo/);
});

test('límites: servicios, email y proyectos', async () => {
  await rejects("UPDATE service_texts SET title = repeat('x', 61) WHERE lang = 'es'", /service_title_1_a_60_caracteres/);
  await rejects("UPDATE service_texts SET summary = repeat('x', 201) WHERE lang = 'es'", /service_summary_1_a_200_caracteres/);
  await rejects("UPDATE site_settings SET contact_email = 'sin-arroba'", /contact_email_formato_valido/);
  await rejects("UPDATE projects SET translations = jsonb_set(translations, '{es,title}', to_jsonb(repeat('x', 161)))", /project_translation_title_hasta_160/);
  await rejects("UPDATE projects SET title = repeat('x', 161)", /value too long/);
});

// ---------- Panel de administración ----------

const post = (path, body, headers = {}) => fetch(BASE + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const asAdmin = (token) => ({ Authorization: `Bearer ${token}` });

test('admin: código correcto → ticket de un solo uso → sesión; el panel exige sesión', async () => {
  const { setCode } = await import('../src/admin-auth.js');
  await setCode('482915');
  await pool.query('DELETE FROM admin_attempts');
  assert.equal((await fetch(BASE + '/api/admin/content')).status, 401);

  const r = await post('/api/admin/login', { code: '482915' }, { 'X-Real-IP': '10.0.0.1' });
  assert.equal(r.status, 200);
  const { ticket } = await r.json();
  const s = await post('/api/admin/session', { ticket });
  assert.equal(s.status, 200);
  const { token } = await s.json();
  assert.equal((await post('/api/admin/session', { ticket })).status, 401); // el ticket no sirve dos veces

  const c = await fetch(BASE + '/api/admin/content', { headers: asAdmin(token) });
  assert.equal(c.status, 200);
  const rows = await c.json();
  const hero = rows.find((x) => x.section === 'hero' && x.field === 'lead');
  assert.ok(hero.es && hero.en && hero.max_len === 200);

  // El código está a la vista en la base; de los tokens solo se guarda su hash
  assert.equal((await pool.query('SELECT code FROM admin_access')).rows[0].code, '482915');
  assert.equal((await pool.query('SELECT 1 FROM admin_sessions WHERE token_hash = $1', [token])).rows.length, 0);

  assert.equal((await post('/api/admin/logout', {}, asAdmin(token))).status, 204);
  assert.equal((await fetch(BASE + '/api/admin/me', { headers: asAdmin(token) })).status, 401);
});

test('admin: editar un texto respeta sus límites y se ve en la landing', async () => {
  const { ticket } = await (await post('/api/admin/login', { code: '482915' }, { 'X-Real-IP': '10.0.0.2' })).json();
  const { token } = await (await post('/api/admin/session', { ticket })).json();
  const put = (value) => fetch(BASE + '/api/admin/content/services/eyebrow/es', {
    method: 'PUT', headers: { 'Content-Type': 'application/json', ...asAdmin(token) }, body: JSON.stringify({ value }) });
  const old = (await pool.query("SELECT value FROM content_texts WHERE section='services' AND field='eyebrow' AND lang='es'")).rows[0].value;
  const bad = await put('x'.repeat(31));
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /máximo es 30/);
  assert.equal((await put('   ')).status, 400);
  assert.equal((await put('Qué hacemos')).status, 200);
  assert.equal((await getJson('/api/content?lang=es')).body.texts.services.eyebrow, 'Qué hacemos');
  await put(old);
});

test('admin: al 3.er código erróneo esa IP queda bloqueada hasta desbloquearla en la base', async () => {
  await pool.query('DELETE FROM admin_attempts');
  const ip = { 'X-Real-IP': '10.0.0.9' };
  for (let i = 0; i < 3; i++) assert.equal((await post('/api/admin/login', { code: '000000' }, ip)).status, 401);
  assert.equal((await post('/api/admin/login', { code: '482915' }, ip)).status, 429);
  assert.deepEqual((await pool.query('SELECT ip, intentos_fallidos::int AS n FROM admin_bloqueos')).rows, [{ ip: '10.0.0.9', n: 3 }]);
  assert.equal((await post('/api/admin/login', { code: '482915' }, { 'X-Real-IP': '10.0.0.10' })).status, 200); // otra IP sí
  await pool.query("DELETE FROM admin_attempts WHERE NOT ok AND ip = '10.0.0.9'");                                 // desbloquear
  assert.equal((await post('/api/admin/login', { code: '482915' }, ip)).status, 200);
  await pool.query('DELETE FROM admin_attempts');
});

test('admin: el código se cambia directo en la base y eso cierra las sesiones', async () => {
  const { ticket } = await (await post('/api/admin/login', { code: '482915' }, { 'X-Real-IP': '10.0.0.3' })).json();
  const { token } = await (await post('/api/admin/session', { ticket })).json();
  await pool.query("UPDATE admin_access SET code = '135790'");
  assert.equal((await fetch(BASE + '/api/admin/me', { headers: asAdmin(token) })).status, 401);
  assert.equal((await post('/api/admin/login', { code: '135790' }, { 'X-Real-IP': '10.0.0.3' })).status, 200);
  await rejects("UPDATE admin_access SET code = '12345a'", /codigo_admin_6_digitos/);
  await pool.query('DELETE FROM admin_attempts');
});

test('admin equipo: crear, editar (cargo, email, redes), ordenar, ocultar y borrar', async () => {
  await pool.query('DELETE FROM admin_attempts');
  const { ticket } = await (await post('/api/admin/login', { code: '135790' }, { 'X-Real-IP': '10.0.0.4' })).json();
  const { token } = await (await post('/api/admin/session', { ticket })).json();
  const call = (method, path, body) => fetch(BASE + '/api/admin' + path, {
    method, headers: { 'Content-Type': 'application/json', ...asAdmin(token) }, body: body && JSON.stringify(body) });

  assert.equal((await fetch(BASE + '/api/admin/team')).status, 401);
  const list = await (await call('GET', '/team')).json();
  assert.equal(list.length, 4);

  // nuevo: queda al final y oculto (no aparece en la landing hasta activarlo)
  const nuevo = await (await call('POST', '/team', { name: 'Ana Pérez', email: 'ana@softenserv.cl' })).json();
  assert.equal(nuevo.slug, 'ana-perez');
  assert.equal(nuevo.active, false);
  assert.ok(!(await getJson('/api/content?lang=es')).body.team.some((m) => m.slug === 'ana-perez'));

  const datos = { name: 'Ana Pérez', email: 'ana@softenserv.cl', active: true, role_es: 'Jefa de proyectos', role_en: 'Project lead',
    bio_es: '', bio_en: '', links: [{ network: 'linkedin', url: 'https://www.linkedin.com/in/ana' }, { network: 'instagram', url: 'https://instagram.com/ana' }] };
  const r = await call('PUT', `/team/${nuevo.id}`, datos);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).links.map((l) => l.network), ['linkedin', 'instagram']);

  // errores claros
  const bad = async (patch, re) => { const x = await call('PUT', `/team/${nuevo.id}`, { ...datos, ...patch }); assert.equal(x.status, 400); assert.match((await x.json()).error, re); };
  await bad({ email: 'ana@' }, /email no es válido/);
  await bad({ role_en: '' }, /cargo/);
  await bad({ links: [{ network: 'linkedin', url: 'http://inseguro.cl' }] }, /https:\/\//);
  await bad({ links: [{ network: 'linkedin', url: 'https://a.cl' }, { network: 'linkedin', url: 'https://b.cl' }] }, /una sola vez/);

  // primero en el carrusel
  const ids = [nuevo.id, ...list.map((m) => m.id)];
  assert.equal((await call('PUT', '/team/order', { ids })).status, 204);
  const landing = (await getJson('/api/content?lang=es')).body.team;
  assert.equal(landing[0].name, 'Ana Pérez');
  assert.equal(landing[0].role, 'Jefa de proyectos');

  assert.equal((await call('DELETE', `/team/${nuevo.id}`)).status, 204);
  assert.equal((await getJson('/api/content?lang=es')).body.team.length, 4);
  await call('PUT', '/team/order', { ids: list.map((m) => m.id) });
  await pool.query('DELETE FROM admin_attempts');
});

test('admin equipo: subir la foto (se guarda en la base y se sirve), rechazar lo que no es imagen, quitarla', async () => {
  await pool.query('DELETE FROM admin_attempts');
  const { ticket } = await (await post('/api/admin/login', { code: '135790' }, { 'X-Real-IP': '10.0.0.5' })).json();
  const { token } = await (await post('/api/admin/session', { ticket })).json();
  const id = (await pool.query("SELECT id FROM team_members WHERE slug = 'camila-rojas'")).rows[0].id;
  // PNG de 1×1 píxel
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  const up = (body, type) => fetch(`${BASE}/api/admin/team/${id}/photo`, { method: 'PUT', headers: { 'Content-Type': type, ...asAdmin(token) }, body });

  assert.equal((await fetch(`${BASE}/api/admin/team/${id}/photo`, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: png })).status, 401);
  assert.equal((await up(Buffer.from('<script>alert(1)</script>'), 'image/png')).status, 400);   // no es un PNG
  assert.equal((await up('hola', 'text/plain')).status, 400);

  const r = await up(png, 'image/png');
  assert.equal(r.status, 200);
  const { photo } = await r.json();
  assert.match(photo, /^\/api\/team\/photo\/\d+\?v=\d+$/);
  const img = await fetch(BASE + photo);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.ok(Buffer.from(await img.arrayBuffer()).equals(png));
  assert.equal((await getJson('/api/content?lang=es')).body.team.find((m) => m.slug === 'camila-rojas').photo, photo);

  const del = await fetch(`${BASE}/api/admin/team/${id}/photo`, { method: 'DELETE', headers: asAdmin(token) });
  assert.equal((await del.json()).photo, 'assets/equipo/sin-foto.svg');
  assert.equal((await fetch(BASE + photo)).status, 404);
  await pool.query("UPDATE team_members SET photo_url = 'assets/equipo/camila-rojas.svg' WHERE slug = 'camila-rojas'");
  await pool.query('DELETE FROM admin_attempts');
});


test('admin empresa y servicios: email, redes y servicios se editan desde el panel', async () => {
  await pool.query('DELETE FROM admin_attempts');
  const { ticket } = await (await post('/api/admin/login', { code: '135790' }, { 'X-Real-IP': '10.0.0.6' })).json();
  const { token } = await (await post('/api/admin/session', { ticket })).json();
  const call = (method, path, body) => fetch(BASE + '/api/admin' + path, {
    method, headers: { 'Content-Type': 'application/json', ...asAdmin(token) }, body: body && JSON.stringify(body) });

  // Empresa: email y lista de redes (visible u oculta, en orden)
  const s0 = await (await call('GET', '/settings')).json();
  assert.deepEqual(s0.links.map((l) => [l.network, l.visible]), [['linkedin', true], ['github', true]]);
  const conRedes = (links) => call('PUT', '/settings', { ...s0, links });
  const bad = await conRedes([...s0.links, { network: 'instagram', url: 'http://x.cl', visible: true }]);
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /https:\/\//);
  assert.match((await (await conRedes([...s0.links, s0.links[0]])).json()).error, /una sola vez/);
  assert.equal((await conRedes([{ network: 'myspace', url: 'https://a.cl' }])).status, 400);
  const r = await conRedes([{ network: 'instagram', url: 'https://instagram.com/softenserv', visible: true },
    { ...s0.links[0] }, { ...s0.links[1], visible: false }]);
  assert.equal(r.status, 200);
  assert.deepEqual((await getJson('/api/content?lang=es')).body.social.map((l) => l.network), ['instagram', 'linkedin']); // GitHub oculto
  await conRedes(s0.links);
  assert.deepEqual((await getJson('/api/content?lang=es')).body.social.map((l) => l.network), ['linkedin', 'github']);

  // Servicios
  const list = await (await call('GET', '/services')).json();
  assert.equal(list.length, 4);
  const nuevo = await (await call('POST', '/services', { title: 'Apps móviles' })).json();
  assert.equal(nuevo.active, false);
  const datos = { icon: 'mobile', active: true, title_es: 'Apps móviles', title_en: 'Mobile apps',
    summary_es: 'Aplicaciones para iOS y Android.', summary_en: 'Apps for iOS and Android.', details_es: '', details_en: '' };
  assert.equal((await call('PUT', `/services/${nuevo.id}`, { ...datos, icon: 'rayo' })).status, 400);
  const largo = await call('PUT', `/services/${nuevo.id}`, { ...datos, title_en: 'x'.repeat(61) });
  assert.equal(largo.status, 400);
  assert.match((await largo.json()).error, /título/);
  assert.equal((await call('PUT', `/services/${nuevo.id}`, datos)).status, 200);
  await call('PUT', '/services/order', { ids: [nuevo.id, ...list.map((x) => x.id)] });
  const landing = (await getJson('/api/content?lang=en')).body.services;
  assert.equal(landing[0].title, 'Mobile apps');
  assert.equal(landing[0].icon, 'mobile');
  assert.equal((await call('DELETE', `/services/${nuevo.id}`)).status, 204);
  await call('PUT', '/services/order', { ids: list.map((x) => x.id) });
  assert.equal((await getJson('/api/content?lang=es')).body.services.length, 4);
  await pool.query('DELETE FROM admin_attempts');
});

test('admin privacidad, proyectos, mensajes y visitas', async () => {
  await pool.query('DELETE FROM admin_attempts');
  const { ticket } = await (await post('/api/admin/login', { code: '135790' }, { 'X-Real-IP': '10.0.0.7' })).json();
  const { token } = await (await post('/api/admin/session', { ticket })).json();
  const call = (method, path, body) => fetch(BASE + '/api/admin' + path, {
    method, headers: { 'Content-Type': 'application/json', ...asAdmin(token) }, body: body && JSON.stringify(body) });

  // Privacidad: editar una sección, agregar otra, versión y fecha → se ve en /api/privacy
  const pol = await (await call('GET', '/privacy')).json();
  assert.equal(pol.sections.length, 8);
  assert.ok(pol.sections[0].es.body.includes('78.290.112-5'));
  const nueva = { ...pol, version: '1.2', updated_on: '2026-12-06',
    sections: [...pol.sections, { es: { heading: 'Cookies', body: 'No usamos cookies.' }, en: { heading: 'Cookies', body: 'We use no cookies.' } }] };
  assert.equal((await call('PUT', '/privacy', { ...nueva, version: '' })).status, 400);
  const sinTitulo = await call('PUT', '/privacy', { ...nueva, sections: [{ es: { heading: '', body: 'x' }, en: { heading: 'x', body: 'x' } }] });
  assert.match((await sinTitulo.json()).error, /sin título|no tiene título/);
  assert.equal((await call('PUT', '/privacy', nueva)).status, 200);
  const pub = (await getJson('/api/privacy?lang=en')).body;
  assert.equal(pub.version, '1.2');
  assert.equal(pub.sections.length, 9);
  assert.equal(pub.sections[8].body, 'We use no cookies.');
  await call('PUT', '/privacy', pol);

  // Proyectos: crear (oculto), completar, ordenar, ocultar, borrar
  const antes = (await getJson('/api/projects?lang=en')).body.length;
  const p = await (await call('POST', '/projects', { title: 'App de turnos' })).json();
  assert.equal(p.active, false);
  assert.equal((await getJson('/api/projects?lang=en')).body.length, antes);
  const datos = { ...p, title_en: 'Shift app', summary_en: 'Shift planning.', category_en: 'Mobile',
    title_es: 'App de turnos', summary_es: 'Planificación de turnos.', category_es: 'Móvil',
    status: 'en_progreso', progress: 40, client: 'empresa', technologies: 'Angular, Node', repo_url: '', demo_url: '', active: true };
  assert.equal((await call('PUT', `/projects/${p.id}`, { ...datos, progress: 140 })).status, 400);
  assert.equal((await call('PUT', `/projects/${p.id}`, { ...datos, demo_url: 'http://x.cl' })).status, 400);
  assert.equal((await call('PUT', `/projects/${p.id}`, { ...datos, title_es: '' })).status, 400);
  const ok = await (await call('PUT', `/projects/${p.id}`, datos)).json();
  assert.deepEqual(ok.technologies, ['Angular', 'Node']);
  const todos = await (await call('GET', '/projects')).json();
  await call('PUT', '/projects/order', { ids: [p.id, ...todos.filter((x) => x.id !== p.id).map((x) => x.id)] });
  const landing = (await getJson('/api/projects?lang=es')).body;
  assert.equal(landing[0].title, 'App de turnos');
  assert.equal(landing[0].category, 'Móvil');
  assert.equal((await call('DELETE', `/projects/${p.id}`)).status, 204);
  assert.equal((await getJson('/api/projects?lang=en')).body.length, antes);

  // Mensajes: sin leer → leído → eliminar
  await postContact({ email: 'cliente@empresa.cl', message: 'Quiero cotizar un sistema.', lang: 'es', consent: true });
  const m1 = await (await call('GET', '/messages?filter=unread')).json();
  const msg = m1.messages.find((m) => m.email === 'cliente@empresa.cl');
  assert.ok(msg && msg.read_at === null && m1.unread >= 1);
  assert.equal((await call('PUT', `/messages/${msg.id}/read`, { read: true })).status, 200);
  assert.ok(!(await (await call('GET', '/messages?filter=unread')).json()).messages.some((m) => m.id === msg.id));
  assert.equal((await call('DELETE', `/messages/${msg.id}`)).status, 204);

  // Visitas: resumen
  const v = await (await call('GET', '/visits')).json();
  assert.equal(v.byDay.length, 30);
  assert.ok(v.totals.total >= 1 && Array.isArray(v.byCountry) && Array.isArray(v.latest));
  assert.equal((await fetch(BASE + '/api/admin/visits')).status, 401);
  await pool.query('DELETE FROM admin_attempts');
});
