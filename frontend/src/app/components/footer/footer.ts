import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n.service';
import { SplashService } from '../../core/splash.service';
import { GoToDirective } from '../../core/go-to.directive';
import { AdminGate } from '../admin-gate/admin-gate';

@Component({
  selector: 'app-footer',
  imports: [GoToDirective, AdminGate],
  template: `
    <footer class="footer">
      <div class="container footer__inner">
        <!-- Logo, reloj con la fecha dentro, acceso al panel y privacidad -->
        <p>
          <img src="assets/logo-ses-blanco.svg" alt="Software Engineering Services" width="124" height="17"
               [style.visibility]="splash.done() ? 'visible' : 'hidden'" />
          <!-- Reloj tipo marcador de básquetbol, con la fecha dentro (mes y año a la izquierda, hora a la derecha) -->
          <span class="clock" role="timer" [attr.aria-label]="month() + ' ' + year() + ', ' + hh() + ':' + mm()">
            <span class="clock__date" aria-hidden="true"><span class="footer__month">{{ month() }} </span>{{ year() }}</span>
            <span class="clock__time">
              <span class="clock__ghost" aria-hidden="true">88<i>:</i>88<span class="clock__sec"><i>:</i>88</span></span>
              <span class="clock__on" aria-hidden="true">{{ hh() }}<i [class.off]="blink()">:</i>{{ mm() }}<span class="clock__sec"><i [class.off]="blink()">:</i>{{ ss() }}</span></span>
            </span>
          </span>
          <!-- Acceso al panel de administración (código de 6 dígitos) -->
          <app-admin-gate class="footer__admin" />
          <span><a class="footer__link" sesGoTo="/privacy">{{ i18n.t().nav.privacy }}</a></span>
        </p>
      </div>
    </footer>
  `,
  styles: `
    /* Fijo abajo, siempre visible. Efecto tubular inverso al del navbar */
    .footer { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; view-transition-name: site-footer; height: var(--footer-h);
      background-color: var(--footer-bg); background-image: var(--footer-tube); box-shadow: var(--footer-neo), var(--footer-tube-shadow); }
    .footer__inner { display: flex; align-items: center; justify-content: center; height: 100%; }
    /* El logo reemplaza al nombre de la empresa dentro del texto */
    .footer p { margin: 0; display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px 22px;
      color: rgba(255,255,255,.78); font-size: .86rem; text-align: center; }
    :host-context([data-theme='dark']) .footer p { color: rgba(255,255,255,.9); }
    .footer__link { color: inherit; text-decoration: underline; text-decoration-color: rgba(255, 255, 255, .4); text-underline-offset: 3px;
      transition: color .2s, text-decoration-color .2s; }
    .footer__admin { display: inline-flex; }
    .footer__link:hover { color: #fff; text-decoration-color: currentColor; }
    .footer img { height: 24px; width: auto; } /* casi del mismo tamaño que el del header (28px), en un footer más delgado */
    /* Reloj: panel negro hundido con dígitos LED ámbar (fuente DSEG7, licencia OFL, en assets/fonts) */
    @font-face { font-family: 'DSEG7'; src: url('/assets/fonts/DSEG7Classic-Bold.woff2') format('woff2'); font-display: swap; }
    .clock { display: inline-flex; align-items: center; gap: 10px; padding: 4px 9px; border-radius: 6px; background: #07090d;
      box-shadow: inset 0 2px 5px rgba(0, 0, 0, .9), 0 1px 0 rgba(255, 255, 255, .12); white-space: nowrap; }
    /* fecha: letras ámbar encendidas, separada de la hora por una línea tenue */
    .clock__date { padding-right: 10px; border-right: 1px solid rgba(255, 176, 32, .22); color: #ffb020;
      font: 700 .74rem/1 ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace; letter-spacing: .08em; text-transform: uppercase;
      text-shadow: 0 0 4px rgba(255, 176, 32, .7), 0 0 9px rgba(255, 120, 0, .35); }
    .clock__time { position: relative; font: 700 .92rem/1 'DSEG7', monospace; letter-spacing: .06em; }
    .clock__ghost { color: rgba(255, 176, 32, .1); }
    .clock__on { position: absolute; inset: 0; color: #ffb020;
      text-shadow: 0 0 4px rgba(255, 176, 32, .85), 0 0 10px rgba(255, 120, 0, .45); }
    .clock i { font-style: normal; }
    .clock i.off { opacity: .12; text-shadow: none; }
    @media (max-width: 720px) { .footer img { height: 21px; } } /* en celular el del header mide 23px */
    @media (max-width: 520px) { .footer p { flex-wrap: nowrap; gap: 12px; font-size: .8rem; white-space: nowrap; }
      .footer__month { display: none; } .clock { gap: 7px; padding: 3px 6px; } .clock__date { padding-right: 7px; font-size: .68rem; }
      .clock__time { font-size: .74rem; } .clock__sec { display: none; } }
    /* en pantallas muy angostas el reloj muestra solo el año */
    @media (max-width: 400px) { .clock__time { display: none; } .clock__date { padding-right: 0; border-right: 0; } }
    @media (max-width: 370px) { .footer img { height: 18px; } }
  `,
})
export class Footer {
  i18n = inject(I18nService);
  splash = inject(SplashService);

  /** Fecha actual del visitante; se revisa cada hora por si cambia el mes con la página abierta. */
  private now = signal(new Date());

  /** Mes en texto y año, en el idioma activo: "November 2026" / "noviembre 2026". */
  month = computed(() => new Intl.DateTimeFormat(this.i18n.lang(), { month: 'long' }).format(this.now())); // en español, en minúscula
  year = computed(() => this.now().getFullYear());

  /** Reloj: hora local del visitante, actualizada cada segundo (los dos puntos parpadean) */
  private tick = signal(new Date());
  private pad = (n: number) => String(n).padStart(2, '0');
  hh = computed(() => this.pad(this.tick().getHours()));
  mm = computed(() => this.pad(this.tick().getMinutes()));
  ss = computed(() => this.pad(this.tick().getSeconds()));
  blink = computed(() => this.tick().getMilliseconds() >= 500);

  constructor() {
    const id = setInterval(() => this.now.set(new Date()), 60 * 60 * 1000);
    const clock = setInterval(() => this.tick.set(new Date()), 500);
    inject(DestroyRef).onDestroy(() => { clearInterval(id); clearInterval(clock); });
  }
}
