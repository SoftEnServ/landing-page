# Software Engineering Services (SoftEnServ) — Sistema web

Landing page en **Angular**, API en **Node.js/Express**, datos en **PostgreSQL**, todo levantado con **Docker Compose**.
Pensado para desplegarse en un servidor propio (por ejemplo un VPS en Clouding) con Docker.

```
ses/
├── docker-compose.yml      # db + api + web
├── .env.example            # variables (copiar a .env)
├── iniciar.bat / .sh       # atajos: levantar todo (Windows / Linux-Mac)
├── detener.bat / .sh       # atajos: apagar todo
├── logo/                   # logo SVG/PNG (normal, blanco, ícono, favicon)
├── db/init/                # SQL que se ejecuta al crear la base por primera vez (esquema y proyectos de ejemplo)
├── api/
│   ├── src/                # API REST (Express + pg)
│   ├── migrations/         # cambios de la base, se aplican solos al arrancar la API
│   └── test/               # pruebas de la API contra una base real
├── frontend/               # Angular + Nginx (sirve la web y reenvía /api a la API)
└── .github/workflows/      # verificación automática en GitHub Actions
```

## Levantar todo

```bash
cp .env.example .env        # cambia POSTGRES_PASSWORD
docker compose up -d --build
```

- Web: http://localhost:8080
- API: http://localhost:8080/api/content?lang=es
- PostgreSQL: localhost:5434 (configurable con `DB_PORT` en `.env`), usuario y clave según `.env`

> Los scripts de `db/init` solo corren la **primera vez** que se crea el volumen; las migraciones
> (`api/migrations`) corren cada vez que arranca la API, cada una una sola vez.
> Para reiniciar la base desde cero (se pierden los datos): `docker compose down -v && docker compose up -d --build`

## Qué viene de la base de datos

| En la página | Tabla(s) |
|---|---|
| Títulos, subtítulos y bajadas de Inicio, Servicios, Proyectos, Nosotros, Contacto y Privacidad (y los 2 puntos destacados y el texto de la casilla de consentimiento de Contacto) | `content_fields` + `content_texts` |
| Las tarjetas de Servicios (título, texto, ícono, orden, visibles u ocultas) y el texto de su ventana | `services` + `service_texts` |
| Las tarjetas de Proyectos (título, resumen, categoría, orden) y el título de cada demo | `projects` |
| Nosotros: cada integrante (nombre, foto, email, orden, visible), su cargo y frase, y sus redes sociales | `team_members` + `team_member_texts` + `team_member_links` |
| La política de privacidad (página `/privacy`), por secciones y en cada idioma | `privacy_sections` (+ versión y fecha en `site_settings`) |
| El email de Contacto, y el email al que llegan los mensajes del formulario | `site_settings` |
| Redes sociales de la empresa: red, dirección, visible u oculta y orden (íconos centrados al pie del Inicio) | `company_links` |
| **Registro** de cada mensaje enviado por el formulario (email, mensaje, idioma, estado del aviso, a qué email se avisó, cuándo aceptó la política y qué versión) | `contact_requests` |
| **Registro de visitas**: IP, país (y región y ciudad con Cloudflare), página de entrada, de dónde viene, idioma, navegador | `visits` (+ vistas `visitas_por_pais` y `visitas_por_dia`) |

En el **código** queda la interfaz, que no es contenido: botones, etiquetas y errores del formulario, el menú,
el código de la terminal del Inicio, los dibujos de los íconos y las maquetas de las demos
(`frontend/src/app/core/i18n/en.ts` y `es.ts`).

Los textos de contenido que también están en esos archivos son **solo un respaldo**: se muestran únicamente
si la API no responde, para que la página nunca quede en blanco. El contenido real es el de la base.

### Cómo fluye el contenido

1. Al abrir la página, Angular pide `GET /api/content?lang=…` **antes de dibujarla** (espera hasta 2,5 s; si la
   API no responde, parte con el respaldo). Al cambiar de idioma pide el otro idioma, una vez.
2. Nginx (contenedor `web`) reenvía `/api/…` a la API (contenedor `api`, puerto 3000).
3. La API consulta PostgreSQL con consultas parametrizadas y responde JSON. Si a un texto le falta la traducción
   pedida, entrega la versión en inglés.
4. `I18nService` combina ese contenido con los textos de la interfaz; las plantillas leen `i18n.t()`.

Archivos clave: `api/src/index.js` (API), `frontend/src/app/core/content.service.ts` (carga del contenido),
`frontend/src/app/core/i18n.service.ts` (combinación con la interfaz).

## Editar el contenido

Con un programa como DBeaver o pgAdmin (servidor `localhost`, puerto `5434`, base `ses`, usuario `ses`),
o desde la terminal: `docker compose exec db psql -U ses -d ses`. Los cambios se ven al recargar la página.

```sql
-- Qué campos de texto existen, dónde se ven y cuál es su largo máximo
SELECT section, field, max_len, description FROM content_fields ORDER BY section, field;

-- Cambiar un texto (es / en)
UPDATE content_texts SET value = 'Software hecho a tu medida'
 WHERE section = 'hero' AND field = 'eyebrow' AND lang = 'es';

-- Servicios: ocultar uno, cambiar el orden, agregar un texto largo para su ventana
UPDATE services SET active = FALSE WHERE slug = 'integrations';
UPDATE services SET sort_order = 0 WHERE slug = 'web-applications';
UPDATE service_texts SET details = 'Primer párrafo…' || chr(10) || 'Segundo párrafo…'
 WHERE lang = 'es' AND service_id = (SELECT id FROM services WHERE slug = 'web-applications');

-- Agregar un servicio (íconos: requirements, web, systems, integrations, mobile, data, cloud, support)
INSERT INTO services (slug, icon, sort_order) VALUES ('mobile-apps', 'mobile', 5);
INSERT INTO service_texts (service_id, lang, title, summary)
SELECT id, v.lang, v.title, v.summary FROM services,
  (VALUES ('es', 'Aplicaciones móviles', 'Apps para iOS y Android.'),
          ('en', 'Mobile apps', 'Apps for iOS and Android.')) AS v(lang, title, summary)
 WHERE slug = 'mobile-apps';

-- Email de contacto (se muestra en Contacto y recibe los mensajes del formulario)
UPDATE site_settings SET contact_email = 'contact@softenserv.cl';

-- Proyectos: texto base en inglés + traducción al español en "translations"
UPDATE projects SET title = 'Customer portal' WHERE slug = 'customer-portal';
UPDATE projects SET translations = jsonb_set(translations, '{es,title}', '"Portal de clientes"') WHERE slug = 'customer-portal';

-- Mensajes recibidos por el formulario
SELECT created_at, email, lang, status, notified_to, consent_at, message FROM contact_requests ORDER BY created_at DESC;
```

### Nosotros (equipo)

Los 4 integrantes que vienen son **de maqueta** (nombres, fotos ilustradas y enlaces de ejemplo): reemplázalos.
Las fotos van en `frontend/public/assets/equipo/` (cuadradas, idealmente 480×480 px en `.webp` o `.jpg`); en la
base se guarda la ruta, por ejemplo `assets/equipo/camila-rojas.webp`. También puede ser una URL `https://…`.

```sql
-- Datos de un integrante
UPDATE team_members SET name = 'Ana Pérez', email = 'ana@softenserv.cl', photo_url = 'assets/equipo/ana-perez.webp'
 WHERE slug = 'camila-rojas';
UPDATE team_member_texts SET role = 'Directora de proyectos', bio = 'Una frase corta sobre ella.'
 WHERE lang = 'es' AND member_id = (SELECT id FROM team_members WHERE slug = 'camila-rojas');

-- Redes sociales: cambiar, agregar o quitar (redes con ícono: linkedin, github, gitlab, x, instagram,
-- facebook, youtube, behance, dribbble, web). Las URL deben empezar con https://
UPDATE team_member_links SET url = 'https://www.linkedin.com/in/ana-perez'
 WHERE network = 'linkedin' AND member_id = (SELECT id FROM team_members WHERE slug = 'camila-rojas');
INSERT INTO team_member_links (member_id, network, url, sort_order)
SELECT id, 'instagram', 'https://www.instagram.com/ana.perez', 3 FROM team_members WHERE slug = 'camila-rojas';
DELETE FROM team_member_links WHERE network = 'github'
   AND member_id = (SELECT id FROM team_members WHERE slug = 'matias-fuentes');

-- Ocultar a alguien, o cambiar el orden
UPDATE team_members SET active = FALSE WHERE slug = 'joaquin-herrera';
UPDATE team_members SET sort_order = 0 WHERE slug = 'valentina-soto';
```

### Política de privacidad

La página `/privacy` (enlazada en el footer y en la casilla del formulario) muestra `privacy_sections`. En el
texto, `{email}` se reemplaza por el email de contacto. **Antes de publicar el sitio, completa los datos
entre corchetes** (domicilio, proveedor del servidor y del correo; el nombre y el RUT ya están) y pide a un abogado que
la revise: es un punto de partida redactado según la Ley 19.628 y la Ley 21.719, no asesoría legal.

```sql
-- Ver lo que falta completar
SELECT lang, sort_order, heading FROM privacy_sections WHERE body LIKE '%[%' ORDER BY lang, sort_order;

-- Cambiar una sección (los saltos de línea se respetan)
UPDATE privacy_sections SET body = replace(body, '[DIRECCIÓN, COMUNA, CIUDAD]', 'Av. Ejemplo 123, Providencia, Santiago') WHERE lang = 'es';
UPDATE privacy_sections SET body = replace(body, '[ADDRESS, DISTRICT, CITY]', 'Av. Ejemplo 123, Providencia, Santiago') WHERE lang = 'en';

-- Al cambiar el contenido de la política, sube la versión y la fecha (los mensajes guardan qué versión se aceptó)
UPDATE site_settings SET privacy_version = '1.1', privacy_updated_on = CURRENT_DATE;
```

### Visitas

Cada vez que alguien abre el sitio se registra **una visita** (una por pestaña; la misma IP cuenta una vez cada
30 minutos; los robots de buscadores no cuentan). El visitante puede desactivarlo en su navegador desde el final
de la página de privacidad. Se borran solas después de `VISITS_RETENTION_DAYS` días (365); los mensajes del
formulario, `CONTACT_RETENTION_DAYS` días (730) después del último mensaje de ese email.

```sql
-- Visitas por país (y visitantes distintos)
SELECT * FROM visitas_por_pais;

-- Visitas por día
SELECT * FROM visitas_por_dia LIMIT 30;

-- Las últimas visitas, con su IP y ubicación
SELECT created_at, host(ip) AS ip, country, region, city, path, referrer, lang FROM visits ORDER BY created_at DESC LIMIT 50;

-- Desde dónde llegan (sitios de procedencia)
SELECT COALESCE(split_part(referrer, '/', 3), '(directo)') AS desde, COUNT(*) FROM visits GROUP BY 1 ORDER BY 2 DESC;
```

**País:** sale de la IP con la base GeoLite2 de MaxMind (paquete `geoip-country`, sin conexión a internet; se
actualiza al actualizar el paquete). *This product includes GeoLite2 data created by MaxMind, available from
https://www.maxmind.com.*

**Región y ciudad** (opcional, con Cloudflare): si el dominio pasa por el proxy de Cloudflare (nube naranja),
pon `TRUST_CLOUDFLARE=true` en `.env` y activa en Cloudflare **Rules → Settings → Add visitor location headers**
(gratis). Así se registra también la IP real del visitante (sin eso, con el proxy activo, se vería la IP de
Cloudflare). No actives `TRUST_CLOUDFLARE` si el sitio no pasa por Cloudflare: cualquiera podría inventar esos datos.

### Límites de largo

La base de datos rechaza cualquier INSERT o UPDATE que se pase del máximo (o deje un texto vacío), con un
mensaje que dice el campo y el límite, por ejemplo: `El texto hero.eyebrow (es) tiene 61 caracteres; el máximo es 60`.

| Contenido | Máximo |
|---|---|
| Textos de contenido | el `max_len` de cada campo en `content_fields` (entre 10 y 400) |
| Integrante: nombre / cargo / frase | 80 / 80 / 160; email con formato de email; redes con URL `https://` |
| Política de privacidad: título / texto de cada sección | 120 / 3000 |
| Servicio: título / resumen / texto de la ventana | 60 / 200 / 1500 |
| Proyecto: título / resumen / categoría (inglés y español) | 160 / 300 / 60 |
| Email de contacto | 160, y debe tener formato de email |

Para cambiar un máximo: `UPDATE content_fields SET max_len = … WHERE …`. No deja bajarlo por debajo de un
texto que ya exista; primero hay que acortarlo.

## Endpoints de la API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado de la API y la base de datos |
| GET | `/api/content?lang=es\|en` | Textos de contenido, servicios, equipo (Nosotros) y email de contacto |
| GET | `/api/privacy?lang=es\|en` | Política de privacidad: versión, fecha y secciones |
| POST | `/api/visit` | Registro de una visita: `{ path, referrer, lang }` (la IP la pone nginx) |
| GET | `/api/projects?lang=es\|en` | Proyectos ordenados. Filtros opcionales: `status`, `category`, `featured=true` |
| GET | `/api/projects/:slug?lang=es\|en` | Un proyecto (404 si no existe) |
| POST | `/api/contact` | Formulario: `{ email, message, lang, consent: true }`. Sin `consent: true` se rechaza. Lo registra y avisa por correo |

## Correo de contacto

Cada mensaje del formulario queda **siempre** registrado en `contact_requests` y luego se envía al email de
`site_settings`, con el asunto **"Contacto Comercial Landing Page"**. Al responder ese correo, la respuesta va
directo al visitante. Para que Gmail permita el envío:

1. Activa la verificación en 2 pasos en la cuenta de Google.
2. Crea una contraseña de aplicación en https://myaccount.google.com/apppasswords
3. Ponla en `.env` como `SMTP_PASS=` (sin espacios) y deja `SMTP_USER=softenserv@gmail.com`.
4. Reconstruye la API: `docker compose up -d --build api`

En `contact_requests.status` queda `enviado`, `error_envio` (revisa `docker compose logs api`)
o `nuevo` (SMTP sin configurar: el mensaje se guardó pero no se avisó).

> El email de la empresa es **contact@softenserv.cl** (y el de cada integrante, `nombre@softenserv.cl`). Para
> que lleguen, hay que configurar el reenvío del dominio al Gmail (Cloudflare Email Routing): ver
> `DOMINIO-Y-CORREO.md`. Mientras no esté listo, los mensajes del formulario igual quedan en `contact_requests`.

## Migraciones de base de datos

La API aplica al arrancar, en orden y una sola vez, los archivos `api/migrations/*.sql` que aún no se hayan
ejecutado (registro en la tabla `schema_migrations`). Para un cambio nuevo, crea el siguiente número
(`006_lo_que_sea.sql`) y reconstruye la API: `docker compose up -d --build api`.

| Migración | Qué hace |
|---|---|
| 001 | Traducciones de los proyectos (columna `translations`) |
| 002 | El formulario pide solo email y mensaje |
| 003 | Slugs de los proyectos en inglés |
| 004 | Texto en inglés de los proyectos en instalaciones nuevas |
| 005 | Contenido desde la base: textos, servicios, email de contacto, límites de largo y registro del idioma |

## Verificación automática (GitHub Actions)

En cada push a `main` y en cada pull request, el flujo **Verificación** (`.github/workflows/verificacion.yml`)
comprueba, sin desplegar nada:

1. **Frontend:** compila en modo producción.
2. **API y base de datos:** crea un PostgreSQL desde cero como Docker (`db/init`), aplica todas las migraciones
   y ejecuta las pruebas de `api/test/`: proyectos, contenido, formulario y límites de largo.
3. **Docker:** construye las imágenes de la API y de la web.

El resultado se ve en la pestaña **Actions** del repositorio. Para correr las pruebas en tu equipo, con Docker
levantado y sin instalar nada fuera de los contenedores:

```bash
docker compose run --rm -v "$PWD/api/test:/app/test" -e TEST_PORT=3999 api npm test
```

> Las pruebas modifican datos temporalmente y los restauran, y dejan un mensaje de prueba en
> `contact_requests`. En GitHub corren contra una base desechable; en tu equipo, mejor sobre una base de desarrollo.

## Demos del portafolio

Cada proyecto tiene una página de demostración (por ahora una maqueta con datos ficticios) en `/demo/<slug>`,
por ejemplo http://localhost:8080/demo/scheduling-professionals. Al hacer clic en la tarjeta del proyecto,
la demo se abre en una pestaña nueva. Las maquetas están en `frontend/src/app/components/demo/mocks.ts`;
para agregar una, crea su componente ahí y su `@case` con el slug en `demo.ts`.

## Dominio y correo con tu dominio

Ver `DOMINIO-Y-CORREO.md`: apuntar softenserv.cl (NIC Chile + Cloudflare) a tu servidor y recibir
contact@softenserv.cl en tu Gmail.

## Desarrollo local (sin Docker para el frontend)

```bash
docker compose up -d db api      # o corre la API con: cd api && npm i && npm run dev
cd frontend && npm install
npx ng serve                     # http://localhost:4200 (reenvía /api a localhost:3000)
```

Para el modo dev, expón el puerto de la API agregando `ports: ["3000:3000"]` al servicio `api`.


## Panel de administración

En el pie de la página hay un botón circular con un candado. Abre una ventana con 6 casillas: al escribir el
código correcto se abre el panel en una pestaña nueva (**admin.softenserv.cl**; en local, `localhost:8080/admin`).

**El código se gestiona directo en la base** (tabla `admin_access`, a la vista):

```sql
-- Ver el código actual
SELECT code, updated_at FROM admin_access;

-- Fijarlo la primera vez, o cambiarlo (6 dígitos). Cambiarlo cierra las sesiones abiertas del panel.
INSERT INTO admin_access (id, code) VALUES (1, '482915')
  ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code;
```

Para entrar a la base: `docker compose exec db psql -U ses -d ses` (o con DBeaver/pgAdmin al puerto 5434).
También existe `docker compose exec api node scripts/admin-code.js 482915` y `ADMIN_CODE` en `.env` (código inicial).

**Bloqueo:** al **3.er código erróneo** esa IP queda bloqueada, y sigue así hasta que la desbloquees en la base.
Además, 20 errores en una hora (sumando todas las IP) bloquean el acceso a todos durante esa hora.

```sql
-- IP bloqueadas
SELECT * FROM admin_bloqueos;
-- Desbloquear una IP, o todas
DELETE FROM admin_attempts WHERE NOT ok AND ip = '190.1.2.3';
DELETE FROM admin_attempts WHERE NOT ok;
-- Todos los intentos recientes (ok = código correcto)
SELECT created_at, host(ip) AS ip, ok FROM admin_attempts ORDER BY created_at DESC LIMIT 30;
-- Cerrar todas las sesiones abiertas del panel
DELETE FROM admin_sessions;
```

**Seguridad:**
- El código queda legible para quien tenga acceso a la base: protege el acceso a la base (no expongas su puerto
  a internet en el servidor).
- El código entrega un pase de un solo uso que vence en 60 segundos; el panel lo canjea por una sesión que vence
  tras 8 horas sin uso y vive solo en esa pestaña. De los pases y sesiones solo se guarda su hash.
  Todo lo que hace el panel lo valida la API (`/api/admin/…`).
- El panel no aparece en buscadores (`noindex`) y no registra visitas.

**En producción:** el nombre del subdominio está en `frontend/src/app/core/subdomain.ts` (`ADMIN_SUBDOMAIN`, hoy
`admin`). Conviene uno difícil de adivinar, solo con letras minúsculas, números y guiones (los dominios no admiten
otros caracteres), p. ej. `admin-7k2q9x`. Crea ese mismo nombre en Cloudflare como registro DNS (tipo A, a la IP del
servidor, igual que `@`): el contenedor `web` responde a ese subdominio y muestra el panel. En local, el panel está en
`localhost:8080/admin`.

**Secciones del panel:**
- **Textos:** títulos, subtítulos y bajadas de la página, en ambos idiomas, con sus límites.
- **Equipo:** integrantes de Nosotros: nombre, email, cargo y frase (español e inglés), redes sociales, visible u
  oculto, posición en el carrusel (flechas ↑ ↓) y agregar o eliminar integrantes. Un integrante nuevo queda al final,
  oculto y con una foto genérica (`assets/equipo/sin-foto.svg`) hasta que lo completes y lo marques visible.
  **Foto:** "Cambiar foto" sube una imagen desde tu PC (JPG, PNG o WebP); el panel la recorta cuadrada al centro y la
  reduce a 480×480 (≈30–60 KB) antes de enviarla. Se guarda en la base (`team_member_photos`) y se respalda con ella.
- **Servicios:** tarjetas de la sección Servicios: ícono (del catálogo del sitio), título, resumen y detalle (español
  e inglés), visible u oculto, orden (flechas ↑ ↓), agregar y eliminar. Un servicio nuevo queda al final y oculto.
- **Empresa:** email de contacto (donde llegan los avisos del formulario) y redes sociales de la empresa: las que
  quieras (LinkedIn, GitHub, Instagram, X, YouTube, TikTok, WhatsApp…), cada una con su dirección, visible u oculta
  y en orden (flechas ↑ ↓). Las visibles aparecen como íconos al pie del Inicio, en ese orden.
- **Proyectos:** los del carrusel de Proyectos: título, categoría y resumen (español e inglés), estado, avance,
  tipo de cliente, tecnologías, repositorio y demo externa, visible u oculto, orden (↑ ↓), agregar y eliminar.
  Un proyecto nuevo queda al final y oculto. Las maquetas de demo existen solo para los proyectos de ejemplo
  (se marcan "con maqueta de demo").
- **Mensajes:** lo recibido por el formulario de Contacto, del más nuevo al más antiguo: sin leer / todos, marcar
  como leído, responder (abre tu correo) y eliminar (p. ej. si la persona pide borrar sus datos).
- **Visitas:** totales (hoy, 7 y 30 días, visitantes distintos), visitas por día, por país, de dónde llegan y las
  últimas 50 con IP, ubicación, página y navegador.
- **Privacidad:** el contenido de la política: secciones con título y texto en español e inglés (agregar, quitar,
  ordenar), versión y fecha. Avisa qué secciones tienen datos pendientes entre corchetes y sugiere subir la versión
  al cambiar el contenido (los mensajes guardan qué versión aceptó cada persona).
- El panel se descarga aparte (solo en /admin): no agrega peso a la página para los visitantes.
