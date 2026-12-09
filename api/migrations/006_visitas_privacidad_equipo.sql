-- =====================================================================================================
-- 006: registro de visitas, política de privacidad, sección "Nosotros" y nuevo email de contacto
--   visits                 una fila por visita: IP, ubicación aproximada (país / región / ciudad), página…
--   visitas_por_pais       vista: visitas y visitantes distintos por país
--   visitas_por_dia        vista: visitas por día
--   privacy_sections       la política de privacidad, por secciones y en cada idioma
--   team_members           integrantes de la sección "Nosotros" (nombre, foto, email, orden, visibles)
--   team_member_texts      el cargo y una frase de cada integrante, en cada idioma
--   team_member_links      redes sociales de cada integrante (LinkedIn y las que se agreguen)
-- Además: site_settings guarda la versión y fecha de la política; contact_requests guarda el consentimiento.
-- =====================================================================================================

-- ---------- Visitas ----------
CREATE TABLE visits (
  id         BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  ip         INET         NOT NULL,
  country    CHAR(2),                      -- código ISO del país (CL, AR, US…), según la IP
  region     VARCHAR(80),                  -- solo si llega desde Cloudflare (encabezados de ubicación)
  city       VARCHAR(80),                  -- ídem
  path       VARCHAR(200) NOT NULL,        -- página de entrada: /, /contact…
  referrer   VARCHAR(300),                 -- sitio desde el que llegó (Google, LinkedIn…), si el navegador lo informa
  lang       CHAR(2) CHECK (lang IN ('es', 'en')),
  user_agent VARCHAR(300)                  -- navegador y sistema
);
CREATE INDEX visits_created_at_idx ON visits (created_at);
CREATE INDEX visits_ip_idx ON visits (ip, created_at);

CREATE VIEW visitas_por_pais AS
  SELECT COALESCE(country, '??') AS pais, COUNT(*) AS visitas, COUNT(DISTINCT ip) AS visitantes,
         MAX(created_at) AS ultima_visita
    FROM visits GROUP BY 1 ORDER BY visitas DESC;

CREATE VIEW visitas_por_dia AS
  SELECT created_at::date AS dia, COUNT(*) AS visitas, COUNT(DISTINCT ip) AS visitantes
    FROM visits GROUP BY 1 ORDER BY 1 DESC;

-- ---------- Política de privacidad ----------
ALTER TABLE site_settings
  ADD COLUMN privacy_version    VARCHAR(20) NOT NULL DEFAULT '1.0',
  ADD COLUMN privacy_updated_on DATE        NOT NULL DEFAULT CURRENT_DATE;

CREATE TABLE privacy_sections (
  id         SERIAL PRIMARY KEY,
  lang       CHAR(2)      NOT NULL CHECK (lang IN ('es', 'en')),
  sort_order SMALLINT     NOT NULL,
  heading    VARCHAR(120) NOT NULL CONSTRAINT privacidad_titulo_no_vacio CHECK (btrim(heading) <> ''),
  -- {email} se reemplaza por el email de contacto; los saltos de línea se respetan
  body       TEXT         NOT NULL CONSTRAINT privacidad_texto_entre_1_y_3000 CHECK (char_length(btrim(body)) BETWEEN 1 AND 3000),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (lang, sort_order)
);
CREATE TRIGGER trg_privacy_sections_updated BEFORE UPDATE ON privacy_sections FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO privacy_sections (lang, sort_order, heading, body) VALUES
('es', 1, 'Quién es responsable de tus datos',
'Software Engineering Services ("SES"), [RAZÓN SOCIAL], RUT [XX.XXX.XXX-X], con domicilio en [DIRECCIÓN, COMUNA, CIUDAD], Chile, es responsable del tratamiento de los datos personales que se recogen en este sitio (softenserv.cl).
Para cualquier consulta sobre tus datos escríbenos a {email}.
Esta política se rige por la Ley N° 19.628 sobre protección de los datos personales y sus modificaciones, incluida la Ley N° 21.719 desde su entrada en vigencia.'),
('es', 2, 'Qué datos recogemos',
'• Formulario de contacto: tu correo electrónico, el mensaje que escribes, el idioma de la página y la fecha y hora del envío.
• Visitas al sitio: la dirección IP desde la que se conecta tu dispositivo, la ubicación aproximada que se deduce de ella (país y, cuando está disponible, región y ciudad), la página por la que entras, el sitio desde el que llegas, el idioma y el tipo de navegador.
No usamos cookies de publicidad ni de seguimiento. Tu navegador guarda solo tus preferencias de idioma y de tema (claro u oscuro), que no salen de tu dispositivo.
No te pedimos datos sensibles: por favor no los incluyas en tu mensaje.'),
('es', 3, 'Para qué los usamos y con qué fundamento',
'• Responder tu consulta y, si lo pides, preparar una propuesta: con tu consentimiento, que entregas al marcar la casilla del formulario.
• Conocer cuántas personas visitan el sitio y desde dónde, y proteger el sitio frente a abusos: por nuestro interés legítimo en mantener y mejorar el sitio, tratando el mínimo de datos necesario.
No vendemos tus datos, no los usamos para publicidad y no tomamos decisiones automatizadas ni hacemos perfiles sobre ti.'),
('es', 4, 'Cuánto tiempo los guardamos',
'• Mensajes del formulario: hasta 24 meses desde nuestro último contacto contigo, salvo que antes nos pidas eliminarlos o que la ley exija conservarlos por más tiempo.
• Registro de visitas: 12 meses; después se elimina automáticamente.'),
('es', 5, 'Con quién los compartimos',
'Solo con los proveedores que necesitamos para operar el sitio, que tratan los datos por encargo nuestro y bajo nuestras instrucciones: el servicio donde se aloja el sitio ([PROVEEDOR DE SERVIDOR, PAÍS]), el servicio de dominio y protección del sitio (Cloudflare) y el servicio de correo con el que recibimos tus mensajes ([PROVEEDOR DE CORREO]).
Algunos de ellos pueden estar fuera de Chile. En ese caso exigimos que den garantías adecuadas de protección.
Solo entregaremos datos a una autoridad cuando la ley nos obligue.'),
('es', 6, 'Tus derechos',
'Puedes pedir en cualquier momento:
• Acceso: saber qué datos tuyos tenemos y para qué.
• Rectificación: corregirlos si están mal o incompletos.
• Supresión: que los eliminemos.
• Oposición: que dejemos de tratarlos.
• Portabilidad: recibirlos en un formato de uso común.
• Bloqueo: que suspendamos temporalmente su tratamiento.
También puedes retirar tu consentimiento, de forma tan simple como lo diste; eso no afecta lo realizado antes.
Escríbenos a {email} desde el correo con el que nos contactaste (o indicándonos cómo verificar tu identidad). Responderemos en un plazo máximo de 30 días corridos, prorrogable una vez por otros 30 días si fuera necesario, y te avisaremos si eso ocurre.
Si no respondemos o no estás de acuerdo con la respuesta, puedes reclamar ante la Agencia de Protección de Datos Personales, desde que entre en funciones, o ante los tribunales, según la normativa vigente.
Si no quieres que se registren tus visitas, puedes desactivarlo para este navegador con el botón al final de esta página.'),
('es', 7, 'Cómo protegemos tus datos',
'El sitio funciona solo con conexión cifrada (HTTPS). Los datos se guardan en una base de datos que no es accesible desde internet, con acceso restringido a las personas de SES que los necesitan para responderte. Si ocurriera un incidente que pusiera en riesgo tus datos, te informaremos y lo comunicaremos a la autoridad según lo exija la ley.'),
('es', 8, 'Cambios a esta política',
'Si cambiamos esta política, publicaremos aquí la nueva versión con su fecha. Si el cambio afecta el uso de datos para los que diste tu consentimiento, te lo pediremos de nuevo.'),

('en', 1, 'Who is responsible for your data',
'Software Engineering Services ("SES"), [LEGAL NAME], tax ID (RUT) [XX.XXX.XXX-X], located at [ADDRESS, DISTRICT, CITY], Chile, is the controller of the personal data collected on this site (softenserv.cl).
For any question about your data, write to us at {email}.
This policy is governed by Chilean Law No. 19,628 on the protection of personal data and its amendments, including Law No. 21,719 once it comes into force.'),
('en', 2, 'What data we collect',
'• Contact form: your email address, the message you write, the language of the page, and the date and time it was sent.
• Site visits: the IP address your device connects from, the approximate location inferred from it (country and, when available, region and city), the page you land on, the site you come from, the language and the type of browser.
We do not use advertising or tracking cookies. Your browser only stores your language and theme (light or dark) preferences, which never leave your device.
We do not ask for sensitive data: please do not include it in your message.'),
('en', 3, 'Why we use it and on what basis',
'• To answer your inquiry and, if you ask, prepare a proposal: with your consent, given when you tick the box in the form.
• To know how many people visit the site and from where, and to protect it against abuse: based on our legitimate interest in maintaining and improving the site, processing the minimum data needed.
We do not sell your data, we do not use it for advertising, and we do not make automated decisions or build profiles about you.'),
('en', 4, 'How long we keep it',
'• Form messages: up to 24 months from our last contact with you, unless you ask us to delete them sooner or the law requires keeping them longer.
• Visit log: 12 months; after that it is deleted automatically.'),
('en', 5, 'Who we share it with',
'Only with the providers we need to run the site, who process the data on our behalf and under our instructions: the hosting service ([SERVER PROVIDER, COUNTRY]), the domain and site protection service (Cloudflare) and the email service through which we receive your messages ([EMAIL PROVIDER]).
Some of them may be located outside Chile. In that case we require them to provide adequate protection guarantees.
We will only disclose data to an authority when required by law.'),
('en', 6, 'Your rights',
'At any time you can request:
• Access: to know what data we hold about you and why.
• Rectification: to correct it if it is wrong or incomplete.
• Erasure: to have it deleted.
• Objection: to have us stop processing it.
• Portability: to receive it in a commonly used format.
• Blocking: to have its processing temporarily suspended.
You can also withdraw your consent, as easily as you gave it; this does not affect anything done before.
Write to {email} from the address you contacted us with (or tell us how to verify your identity). We will answer within 30 calendar days at most, extendable once by another 30 days if necessary, and we will let you know if that happens.
If we do not answer or you disagree with our answer, you can file a complaint with the Chilean Personal Data Protection Agency, once it is operating, or with the courts, under the applicable rules.
If you do not want your visits to be logged, you can turn it off for this browser with the button at the end of this page.'),
('en', 7, 'How we protect your data',
'The site only works over an encrypted connection (HTTPS). Data is stored in a database that is not reachable from the internet, with access restricted to the SES people who need it to answer you. If an incident put your data at risk, we would inform you and notify the authority as required by law.'),
('en', 8, 'Changes to this policy',
'If we change this policy, we will publish the new version here with its date. If the change affects the use of data you consented to, we will ask for your consent again.');

-- ---------- Consentimiento en el formulario ----------
ALTER TABLE contact_requests
  ADD COLUMN consent_at      TIMESTAMPTZ,   -- cuándo aceptó la política (casilla del formulario)
  ADD COLUMN privacy_version VARCHAR(20);   -- versión de la política que aceptó

-- ---------- Nosotros (equipo) ----------
CREATE TABLE team_members (
  id         SERIAL PRIMARY KEY,
  slug       VARCHAR(60)  NOT NULL UNIQUE,
  name       VARCHAR(80)  NOT NULL CONSTRAINT integrante_nombre_entre_1_y_80 CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  -- ruta de la foto dentro del sitio (frontend/public) o una URL https://
  photo_url  VARCHAR(300) NOT NULL,
  email      VARCHAR(160) NOT NULL
    CONSTRAINT integrante_email_formato_valido CHECK (email ~ '^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$'),
  sort_order SMALLINT     NOT NULL DEFAULT 0,
  active     BOOLEAN      NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_team_members_updated BEFORE UPDATE ON team_members FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE team_member_texts (
  member_id INT     NOT NULL REFERENCES team_members (id) ON DELETE CASCADE,
  lang      CHAR(2) NOT NULL CHECK (lang IN ('es', 'en')),
  role      VARCHAR(80)  NOT NULL CONSTRAINT integrante_cargo_entre_1_y_80 CHECK (char_length(btrim(role)) BETWEEN 1 AND 80),
  bio       VARCHAR(160) CONSTRAINT integrante_frase_hasta_160 CHECK (char_length(bio) <= 160),
  PRIMARY KEY (member_id, lang)
);

CREATE TABLE team_member_links (
  id         SERIAL PRIMARY KEY,
  member_id  INT         NOT NULL REFERENCES team_members (id) ON DELETE CASCADE,
  -- red social: el ícono está en el código; para agregar otra red, sumarla aquí y en about.ts
  network    VARCHAR(20) NOT NULL
    CONSTRAINT red_social_conocida CHECK (network IN ('linkedin', 'github', 'gitlab', 'x', 'instagram', 'facebook', 'youtube', 'behance', 'dribbble', 'web')),
  url        VARCHAR(300) NOT NULL CONSTRAINT red_social_url_https CHECK (url ~ '^https://[^\s]+$'),
  sort_order SMALLINT    NOT NULL DEFAULT 0,
  UNIQUE (member_id, network)
);

-- Contenido de maqueta: reemplazar por los datos reales
INSERT INTO team_members (slug, name, photo_url, email, sort_order) VALUES
  ('camila-rojas',    'Camila Rojas',    'assets/equipo/camila-rojas.svg',    'camila@softenserv.cl',    1),
  ('matias-fuentes',  'Matías Fuentes',  'assets/equipo/matias-fuentes.svg',  'matias@softenserv.cl',    2),
  ('valentina-soto',  'Valentina Soto',  'assets/equipo/valentina-soto.svg',  'valentina@softenserv.cl', 3),
  ('joaquin-herrera', 'Joaquín Herrera', 'assets/equipo/joaquin-herrera.svg', 'joaquin@softenserv.cl',   4);

INSERT INTO team_member_texts (member_id, lang, role, bio)
SELECT m.id, v.lang, v.role, v.bio FROM team_members m JOIN (VALUES
  ('camila-rojas',    'es', 'Directora y analista de requerimientos', 'Traduce lo que necesitas en un plan claro, con alcance y plazos.'),
  ('camila-rojas',    'en', 'Director & requirements analyst',        'Turns what you need into a clear plan, with scope and timelines.'),
  ('matias-fuentes',  'es', 'Arquitecto de software',                 'Diseña sistemas que crecen contigo sin perder estabilidad.'),
  ('matias-fuentes',  'en', 'Software architect',                     'Designs systems that grow with you without losing stability.'),
  ('valentina-soto',  'es', 'Desarrolladora full stack',              'Construye aplicaciones web rápidas, de la base de datos a la pantalla.'),
  ('valentina-soto',  'en', 'Full-stack developer',                   'Builds fast web apps, from the database to the screen.'),
  ('joaquin-herrera', 'es', 'Diseñador UX/UI',                        'Hace que cada pantalla sea simple de entender y agradable de usar.'),
  ('joaquin-herrera', 'en', 'UX/UI designer',                         'Makes every screen easy to understand and pleasant to use.')
) AS v(slug, lang, role, bio) ON v.slug = m.slug;

INSERT INTO team_member_links (member_id, network, url, sort_order)
SELECT m.id, v.network, v.url, v.ord FROM team_members m JOIN (VALUES
  ('camila-rojas',    'linkedin', 'https://www.linkedin.com/in/ejemplo-camila-rojas', 1),
  ('matias-fuentes',  'linkedin', 'https://www.linkedin.com/in/ejemplo-matias-fuentes', 1),
  ('matias-fuentes',  'github',   'https://github.com/ejemplo-matias', 2),
  ('valentina-soto',  'linkedin', 'https://www.linkedin.com/in/ejemplo-valentina-soto', 1),
  ('valentina-soto',  'github',   'https://github.com/ejemplo-valentina', 2),
  ('joaquin-herrera', 'linkedin', 'https://www.linkedin.com/in/ejemplo-joaquin-herrera', 1),
  ('joaquin-herrera', 'behance',  'https://www.behance.net/ejemplo-joaquin', 2)
) AS v(slug, network, url, ord) ON v.slug = m.slug;

-- ---------- Textos de contenido nuevos ----------
INSERT INTO content_fields (section, field, max_len, description) VALUES
  ('about',   'eyebrow',     30,  'Nosotros: título grande de la sección (también en el menú)'),
  ('about',   'title',       120, 'Nosotros: subtítulo'),
  ('about',   'lead',        300, 'Nosotros: texto de presentación'),
  ('contact', 'consent',     200, 'Contacto: texto de la casilla de consentimiento (antes del enlace a la política)'),
  ('contact', 'consentLink', 60,  'Contacto: texto del enlace a la política de privacidad'),
  ('privacy', 'eyebrow',     30,  'Privacidad: título grande'),
  ('privacy', 'title',       120, 'Privacidad: subtítulo'),
  ('privacy', 'lead',        300, 'Privacidad: introducción');

INSERT INTO content_texts (section, field, lang, value) VALUES
  ('about',   'eyebrow',     'es', 'Nosotros'),
  ('about',   'eyebrow',     'en', 'About us'),
  ('about',   'title',       'es', 'Las personas detrás de cada solución'),
  ('about',   'title',       'en', 'The people behind every solution'),
  ('about',   'lead',        'es', 'Somos un equipo de ingeniería en software que escucha primero y construye después: cada proyecto lo acompañan las mismas personas, de la primera reunión a la entrega.'),
  ('about',   'lead',        'en', 'We are a software engineering team that listens first and builds second: the same people stay with each project, from the first meeting to delivery.'),
  ('contact', 'consent',     'es', 'Acepto que SES use mi correo y mi mensaje para responder a mi consulta, según la'),
  ('contact', 'consent',     'en', 'I agree that SES may use my email and message to answer my inquiry, as described in the'),
  ('contact', 'consentLink', 'es', 'Política de privacidad'),
  ('contact', 'consentLink', 'en', 'Privacy policy'),
  ('privacy', 'eyebrow',     'es', 'Privacidad'),
  ('privacy', 'eyebrow',     'en', 'Privacy'),
  ('privacy', 'title',       'es', 'Política de privacidad y tratamiento de datos personales'),
  ('privacy', 'title',       'en', 'Privacy and personal data policy'),
  ('privacy', 'lead',        'es', 'Qué datos recogemos en este sitio, para qué, por cuánto tiempo y cómo puedes ejercer tus derechos.'),
  ('privacy', 'lead',        'en', 'What data we collect on this site, why, for how long, and how you can exercise your rights.');

-- ---------- Email de contacto de la empresa ----------
-- (solo si sigue el anterior: si ya se cambió a mano, se respeta)
UPDATE site_settings SET contact_email = 'contacto@softenserv.cl' WHERE contact_email = 'softenserv@gmail.com';
