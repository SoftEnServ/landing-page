import { Injectable, inject } from '@angular/core';
import { I18nService } from './i18n.service';

const OPT_OUT = 'ses-no-visits';  // el visitante pidió no registrar sus visitas (página de privacidad)
const SENT = 'ses-visit';         // ya se registró la visita en esta sesión (pestaña) del navegador

/**
 * Registro de visitas: al abrir el sitio se avisa una vez a la API (POST /api/visit), que guarda la IP,
 * el país (y región y ciudad si llegan desde Cloudflare), la página de entrada, de dónde viene y el idioma.
 * No usa cookies. Se puede desactivar por navegador desde la página de privacidad.
 */
@Injectable({ providedIn: 'root' })
export class VisitService {
  private i18n = inject(I18nService);

  optedOut(): boolean {
    try { return localStorage.getItem(OPT_OUT) === '1'; } catch { return false; }
  }

  setOptOut(off: boolean) {
    try { off ? localStorage.setItem(OPT_OUT, '1') : localStorage.removeItem(OPT_OUT); } catch { /* sin almacenamiento */ }
  }

  /** Registra la visita (una vez por sesión del navegador). Nunca falla ni retrasa la página. */
  record() {
    try {
      if (this.optedOut() || sessionStorage.getItem(SENT)) return;
      sessionStorage.setItem(SENT, '1');
    } catch { return; }
    // El sitio de procedencia, solo si es otro sitio (no la propia página al recargar)
    let referrer = '';
    try { if (document.referrer && new URL(document.referrer).host !== location.host) referrer = document.referrer; } catch { /* inválido */ }
    void fetch('/api/visit', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: location.pathname, referrer, lang: this.i18n.lang() }),
    }).catch(() => { /* sin conexión con la API: no importa */ });
  }
}
