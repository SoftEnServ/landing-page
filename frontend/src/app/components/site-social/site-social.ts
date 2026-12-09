import { Component, computed, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { I18nService } from '../../core/i18n.service';
import { NavService } from '../../core/nav.service';
import { SplashService } from '../../core/splash.service';
import { SmoothScrollService } from '../../core/smooth-scroll.service';
import { NETWORKS } from '../../core/social-icons';

/**
 * Redes de la empresa, fijas y centradas justo sobre el footer en todas las secciones de la landing,
 * excepto Contacto (ahí se ocultan con un desvanecido). La lista viene de la base (Admin → Empresa).
 */
@Component({
  selector: 'app-site-social',
  template: `
    @if (i18n.social().length) {
      <nav class="site-social" [class.site-social--hidden]="hidden()" [attr.aria-hidden]="hidden()" aria-label="Redes de SoftEnServ">
        @for (l of i18n.social(); track l.network) {
          <a class="social" [class]="'social social--' + l.network" [href]="l.url" target="_blank" rel="noopener noreferrer"
             [attr.tabindex]="hidden() ? -1 : 0"
             [attr.aria-label]="net(l.network).label + ' de SoftEnServ'" [attr.title]="net(l.network).label">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                 stroke-linejoin="round" aria-hidden="true" [innerHTML]="icon(l.network)"></svg>
          </a>
        }
      </nav>
    }
  `,
  styles: `
    .site-social { position: fixed; left: 50%; bottom: calc(var(--footer-h) + clamp(10px, 2.4vh, 22px)); z-index: 30;
      transform: translateX(-50%); display: flex; justify-content: center; gap: 12px;
      transition: opacity .35s ease, transform .35s ease, visibility 0s; }
    .site-social--hidden { opacity: 0; visibility: hidden; pointer-events: none; transform: translate(-50%, 14px);
      transition: opacity .3s ease, transform .3s ease, visibility 0s .3s; }
    .social { width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center; color: var(--heading);
      background-color: var(--surface); background-image: var(--nav-tube); border: 1px solid var(--line);
      box-shadow: var(--tube-inset), var(--neo-bevel), var(--neo-raise-sm); transition: color .2s, border-color .2s, transform .25s, box-shadow .25s; }
    .social:hover { --c: var(--teal); color: var(--c); border-color: var(--c); transform: translateY(-2px); }
    .social--linkedin:hover { --c: #0a66c2; }
    :host-context([data-theme='dark']) .social--linkedin:hover { --c: #4d9fe8; }
    .social--instagram:hover { --c: #d62976; }
    .social--facebook:hover { --c: #1877f2; }
    .social--youtube:hover { --c: #ff0000; }
    .social--whatsapp:hover { --c: #25d366; }
    .social:active { box-shadow: var(--neo-press); transform: none; }
    .social--github:hover, .social--x:hover, .social--tiktok:hover { --c: #181717; }
    :host-context([data-theme='dark']) .social--github:hover, :host-context([data-theme='dark']) .social--x:hover,
    :host-context([data-theme='dark']) .social--tiktok:hover { --c: #f0f6fc; }
    @media (max-width: 520px) { .site-social { gap: 10px; } .social { width: 36px; height: 36px; } .social svg { width: 17px; height: 17px; } }
  `,
})
export class SiteSocial {
  i18n = inject(I18nService);
  private nav = inject(NavService);
  private scroll = inject(SmoothScrollService);
  private splash = inject(SplashService);
  private sanitizer = inject(DomSanitizer);
  private icons = new Map<string, SafeHtml>();

  /** Oculto durante el splash, fuera de la landing (p. ej. /privacy) y en la sección Contacto. */
  hidden = computed(() => !this.splash.done() || this.nav.path() !== '/' || this.scroll.active() === 'contacto');

  net(key: string) { return NETWORKS[key] ?? NETWORKS['web']; }
  icon(key: string): SafeHtml {
    let v = this.icons.get(key);
    if (!v) { v = this.sanitizer.bypassSecurityTrustHtml(this.net(key).svg); this.icons.set(key, v); }
    return v;
  }
}
