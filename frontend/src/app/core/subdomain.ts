/**
 * Páginas de demostración: cada proyecto del portafolio se abre en <sitio>/demo/<slug>,
 * por ejemplo softenserv.cl/demo/scheduling-professionals o localhost:8080/demo/scheduling-professionals.
 * Funciona igual en GitHub Pages y en el servidor propio, sin DNS adicional.
 *
 * Por compatibilidad, en local también se reconoce el formato anterior por subdominio
 * (scheduling-professionals.localhost:8080). En dominios reales no: usuario.github.io
 * o www.softenserv.cl no deben confundirse con una demostración.
 */
const isIp = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':');
const DEMO_PATH = /^\/demo\/([a-z0-9-]+)\/?$/i;

/** Slug del proyecto en subdominio de localhost (formato anterior); null si no hay. */
function subdomainSlug(host: string): string | null {
  if (isIp(host)) return null;
  const labels = host.toLowerCase().split('.');
  return labels.length >= 2 && labels[labels.length - 1] === 'localhost' ? labels[0] : null;
}

/** Slug del proyecto si la página abierta es una demostración; null en el sitio principal. */
export function demoSlug(path = location.pathname, host = location.hostname): string | null {
  const m = DEMO_PATH.exec(path);
  return m ? m[1].toLowerCase() : subdomainSlug(host);
}

/** Dominio del sitio principal (sin el subdominio de demostración ni "www"). */
export function baseHost(host = location.hostname): string {
  if (isIp(host)) return host;
  const labels = host.toLowerCase().split('.');
  if (subdomainSlug(host)) labels.shift();
  return labels.join('.');
}

const withPort = () => (location.port ? `:${location.port}` : '');

/** Dirección de la demostración de un proyecto (con el idioma actual). */
export function demoUrl(slug: string, lang: string): string {
  return `${location.origin}/demo/${encodeURIComponent(slug)}?lang=${lang}`;
}

/**
 * Subdominio del panel de administración en producción: <ADMIN_SUBDOMAIN>.softenserv.cl.
 * Conviene un nombre difícil de adivinar. Solo letras minúsculas, números y guiones (es lo único que admiten los
 * dominios), p. ej. 'admin-7k2q9x'. Al cambiarlo, crear el mismo nombre como registro DNS en Cloudflare.
 * En local (localhost o una IP) el panel está en la ruta /admin.
 */
export const ADMIN_SUBDOMAIN = 'admin';

/** ¿Esta página es el panel de administración? (subdominio admin.… o, en local, la ruta /admin) */
export function isAdminPage(path = location.pathname, host = location.hostname): boolean {
  return host.toLowerCase().startsWith(`${ADMIN_SUBDOMAIN}.`) || /^\/admin(\/|$)/.test(path);
}

/**
 * Dirección del panel de administración: admin.softenserv.cl en el dominio real; en local (localhost o una IP)
 * la ruta /admin del mismo sitio (p. ej. localhost:8080/admin).
 */
export function adminUrl(): string {
  const host = location.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || isIp(host)) return `${location.origin}/admin`;
  return `${location.protocol}//${ADMIN_SUBDOMAIN}.${baseHost(host).replace(/^www\./, '')}${withPort()}/`;
}

/** Dirección del sitio principal. */
export function mainUrl(): string {
  return subdomainSlug(location.hostname)
    ? `${location.protocol}//${baseHost()}${withPort()}/`
    : `${location.origin}/`;
}
