import { Component, DestroyRef, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n.service';
import { NavService } from '../../core/nav.service';
import { SplashService } from '../../core/splash.service';
import { SmoothScrollService } from '../../core/smooth-scroll.service';

/**
 * Botón flotante:
 *  - en la landing lleva a Contacto (ícono de mensaje)
 *  - en Contacto muestra una flecha y vuelve a la página anterior
 * Aparece tras el splash inflándose como un globo.
 * En la landing, tras esperar 6 s, se vuelve a inflar en ciclo (pausas de 0,9 s y 1,8 s, alternadas).
 * Al llegar a la sección Contacto se va lanzado como una moneda (sube girando y desaparece); al salir de
 * Contacto vuelve igual: cae girando y se bambolea hasta quedar quieto (y el ciclo de inflado vuelve a empezar).
 */
@Component({
  selector: 'app-contact-fab',
  template: `
    <button type="button" class="fab btn btn--primary" [class.fab--hidden]="!splash.done()" [class.fab--away]="away()" [class.fab--on-contact]="onSubpage()"
            [attr.aria-hidden]="!splash.done() || away()" [attr.tabindex]="splash.done() && !away() ? 0 : -1"
            [attr.aria-label]="label()" [attr.title]="label()" (click)="onClick($event)">
      <span class="fab__icon" [class.fab__icon--back]="onSubpage()">
        @if (onSubpage()) {
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
        } @else {
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        }
      </span>
      <span class="fab__label">{{ label() }}</span>
    </button>
  `,
  styles: `
    .fab { position: fixed; z-index: 45; view-transition-name: contact-fab; right: 24px; bottom: calc(var(--footer-h) + 20px);
      /* Ancho fijo: no cambia de tamaño al pasar de "Let's talk" a "Back" ni al cambiar de idioma */
      width: 160px; height: 52px; padding: 0 18px; justify-content: center; border-radius: 10px; /* como los demás botones: esquinas poco suavizadas */ gap: 10px; font: inherit; font-weight: 600; font-size: .95rem;
      opacity: 1; transition: opacity 300ms ease, transform 350ms ease, box-shadow 350ms ease, background-color 250ms ease; }
    .fab--hidden { opacity: 0; pointer-events: none; }
    /* En la sección Contacto: fuera (después del giro de moneda) */
    .fab--away { visibility: hidden; pointer-events: none; }
    .fab__icon { display: grid; place-items: center; animation: icon-in 450ms cubic-bezier(.3, 1.5, .5, 1); }
    @keyframes icon-in { from { rotate: -90deg; scale: .4; opacity: 0; } }
    /* En celular, solo el ícono */
    @media (max-width: 720px) {
      .fab { right: 16px; bottom: calc(var(--footer-h) + 16px); width: 56px; height: 56px; padding: 0; }
      .fab__label { display: none; }
      /* En Contacto no cabe sin tapar el formulario, y volver ya está en el menú y en la casita del header */
      .fab--on-contact { display: none; }
    }
  `,
})
export class ContactFab {
  i18n = inject(I18nService);
  splash = inject(SplashService);
  private nav = inject(NavService);
  private scroll = inject(SmoothScrollService);
  private el = inject<ElementRef<HTMLElement>>(ElementRef);

  /** En la sección Contacto: el botón deja de inflarse y, al pulsarlo, lleva al formulario */
  onContact = computed(() => this.nav.path() === '/' && this.scroll.active() === 'contacto');
  /** En otra página que no es la landing (Privacidad): el botón vuelve atrás */
  onSubpage = computed(() => this.nav.path() !== '/');
  label = computed(() => (this.onSubpage() ? this.i18n.t().nav.back : this.i18n.t().nav.cta));
  /** Botón fuera de la pantalla (en la sección Contacto) */
  away = signal(false);
  private coinToken = 0;

  /** Espera antes de empezar el ciclo y pausas entre inflados en la landing. */
  private readonly START_DELAY = 6000;
  private readonly PAUSES = [900, 1800];
  private loopToken = 0;       // cambia cada vez que se inicia o detiene el ciclo
  private looping = false;

  constructor() {
    let appeared = false;
    let wasContact: boolean | null = null; // para actuar solo cuando se entra o se sale de Contacto
    effect(() => {
      if (!this.splash.done()) return;
      const contact = this.onContact();
      const quiet = this.onSubpage() || contact;
      if (!appeared) {
        appeared = true;
        // Si la página se abre directo en Contacto, el botón espera fuera hasta que se salga de la sección
        wasContact = contact;
        if (contact) { this.away.set(true); return; }
        // Primera aparición tras el splash: inflado desde cero, con ondas
        requestAnimationFrame(async () => {
          await this.inflate(true);
          if (!this.onSubpage() && !this.onContact()) this.startLoop();
        });
        return;
      }
      if (quiet) this.stopLoop();
      if (contact === wasContact) { if (!quiet) this.startLoop(); return; }
      wasContact = contact;
      if (contact) void this.coinAway();
      else void this.coinBack().then(() => { if (!this.onSubpage() && !this.onContact()) this.startLoop(); });
    });
    inject(DestroyRef).onDestroy(() => this.stopLoop());
  }

  onClick(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const from = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (this.onSubpage()) this.nav.back(from);
    else if (this.onContact()) document.querySelector<HTMLElement>('#contacto input[formcontrolname="email"]')?.focus();
    else this.nav.go('contacto');
  }

  private get btn() { return this.el.nativeElement.querySelector<HTMLElement>('.fab'); }

  /** Ciclo en la landing: espera 6 s → inflado → pausa 0,9 s → inflado → pausa 1,8 s → inflado → ... */
  private async startLoop() {
    if (this.looping) return; // ya está corriendo
    this.looping = true;
    const token = ++this.loopToken;
    let i = 0;
    let first = true;
    while (this.loopToken === token) {
      const pause = first ? this.START_DELAY : this.PAUSES[i++ % this.PAUSES.length];
      first = false;
      await new Promise((r) => setTimeout(r, pause));
      if (this.loopToken !== token || this.onSubpage() || this.onContact()) break;
      await this.inflate(false);
    }
    if (this.loopToken === token) this.looping = false;
  }

  private stopLoop() {
    this.loopToken++; // invalida el ciclo en curso
    this.looping = false;
    this.btn?.getAnimations().filter((a) => a.id === 'inflate').forEach((a) => a.cancel());
  }

  /**
   * Globo: crece hasta casi el doble, se balancea, se encoge y rebota varias veces hasta quedar normal.
   * @param first primera aparición (desde tamaño cero y con ondas al final)
   */
  private async inflate(first: boolean) {
    const btn = this.btn;
    if (!btn) return;
    const start = first
      ? { scale: '0 0', translate: '0 40px', rotate: '0deg', opacity: 0, offset: 0 }
      : { scale: '1 1', translate: '0 0', rotate: '0deg', opacity: 1, offset: 0 };
    const anim = btn.animate(
      [
        start,
        { scale: first ? '0.5 0.75' : '0.82 0.9', translate: '0 16px', rotate: '-6deg', opacity: 1, offset: 0.12 },
        { scale: '1.85 1.55', translate: '0 -34px', rotate: '5deg', offset: 0.32 },
        { scale: '0.7 0.86', translate: '0 6px', rotate: '-4deg', offset: 0.46 },
        { scale: '1.4 1.2', translate: '0 -16px', rotate: '3deg', offset: 0.58 },
        { scale: '0.86 0.94', translate: '0 2px', rotate: '-2deg', offset: 0.7 },
        { scale: '1.15 1.07', translate: '0 -6px', rotate: '1deg', offset: 0.8 },
        { scale: '0.96 0.99', translate: '0 0', rotate: '0deg', offset: 0.9 },
        { scale: '1 1', translate: '0 0', rotate: '0deg', opacity: 1, offset: 1 },
      ],
      { duration: 1900, easing: 'ease-in-out', id: 'inflate' },
    );
    if (first) {
      // Dos ondas que se expanden alrededor del botón
      const ring = (delay: number) => btn.animate(
        [
          { boxShadow: 'var(--btn-inset), 0 0 0 0 rgba(var(--rust-rgb), .75)' },
          { boxShadow: 'var(--btn-inset), 0 0 0 36px rgba(var(--rust-rgb), 0)' },
        ],
        { duration: 1000, delay, easing: 'ease-out' },
      );
      ring(1500);
      ring(2000);
    }
    try { await anim.finished; } catch { /* cancelado al ir a Contacto */ }
  }

  /**
   * Moneda: cuadros de un lanzamiento. Sube girando (dos vueltas) mientras se achica y se desvanece en lo alto.
   * Al revés, es la vuelta: aparece arriba, cae girando y se bambolea sobre la mesa hasta quedar plana.
   */
  private coinFrames(away: boolean): Keyframe[] {
    const frames: Keyframe[] = [];
    const N = 60, H = 150;
    const AIR = away ? 1 : 0.5;  // la vuelta usa la mitad del tiempo en caer y la otra mitad en bambolearse
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      let y = 0, rx = 0, ry = 0, sc = 1, op = 1;
      if (t <= AIR) {
        // u: 0 = en el suelo, 1 = en lo alto (al irse avanza 0→1; al volver, 1→0)
        const k = t / AIR, u = away ? k : 1 - k;
        y = -H * (1 - Math.pow(1 - u, 2));   // desacelera al subir (y acelera al caer)
        rx = 720 * u;
        sc = 1 - 0.55 * u;
        op = u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45;
      } else {
        const v = (t - AIR) / (1 - AIR);
        y = -8 * Math.abs(Math.sin(Math.PI * 2 * v)) * Math.pow(1 - v, 2.2);  // rebotitos
        const tilt = 30 * Math.pow(1 - v, 1.5);                              // bamboleo que se apaga
        const angle = 2 * Math.PI * (1.2 * v + 4 * v * v);
        rx = tilt * Math.sin(angle);
        ry = tilt * Math.cos(angle);
      }
      frames.push({ transform: `perspective(420px) translateY(${y.toFixed(2)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${sc.toFixed(3)})`,
        opacity: +op.toFixed(3), offset: t });
    }
    return frames;
  }

  /** Al entrar en Contacto: se va como una moneda lanzada hacia arriba */
  private async coinAway() {
    const btn = this.btn;
    const token = ++this.coinToken;
    if (!btn || this.away()) return;
    btn.getAnimations().filter((a) => a.id === 'coin').forEach((a) => a.cancel());
    const anim = btn.animate(this.coinFrames(true), { duration: 900, easing: 'ease-in', fill: 'forwards', id: 'coin' });
    try { await anim.finished; } catch { return; } // cancelado: volvió a salir de Contacto a mitad del giro
    if (token !== this.coinToken) return;
    this.away.set(true);
    anim.cancel();
  }

  /** Al salir de Contacto: vuelve cayendo y girando como una moneda */
  private async coinBack() {
    const btn = this.btn;
    const token = ++this.coinToken;
    if (!btn) return;
    const midway = btn.getAnimations().filter((a) => a.id === 'coin');
    if (!this.away() && !midway.length) return; // ya estaba a la vista
    midway.forEach((a) => a.cancel());
    this.away.set(false);
    const anim = btn.animate(this.coinFrames(false), { duration: 1500, easing: 'linear', id: 'coin' });
    try { await anim.finished; } catch { /* cancelado */ }
    if (token !== this.coinToken) return;
  }
}
