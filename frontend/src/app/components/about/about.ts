import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, signal, viewChild } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { I18nService } from '../../core/i18n.service';
import { SmoothScrollService } from '../../core/smooth-scroll.service';
import { NETWORKS } from '../../core/social-icons';


/**
 * Nosotros: presentación del equipo. Cada integrante (de la base de datos) con su foto, nombre, cargo,
 * una frase, sus redes sociales y su email. En celular, las tarjetas son un carrusel que se desliza.
 */
@Component({
  selector: 'app-about',
  template: `
    <section id="nosotros" class="section">
      <div class="engineer-bg" aria-hidden="true"></div>
      <div class="container">
        <div class="section__head">
          <span class="eyebrow"><span class="tall">{{ t().eyebrow }}</span></span>
          <h2>{{ t().title }}</h2>
          <!-- Sin texto de presentación (lead): así el título queda a la altura del de Servicios y Proyectos y
               la sección cabe sin scroll. El texto sigue en la base (about.lead) por si se quiere volver a mostrar. -->
        </div>

        <div class="team" #team [class.is-in]="shown()" [class.is-carousel]="carousel()" (scroll)="onTeamScroll()"
             (mouseenter)="hovering = true" (mouseleave)="hovering = false"
             (pointerdown)="userMoved()" (wheel)="userMoved()" (touchstart)="userMoved()">
          @for (m of t().team; track m.slug) {
            <article class="member" [style.--i]="$index">
              <div class="member__photo"><span class="member__pic"><img [src]="m.photo" [alt]="m.name" width="240" height="240" loading="lazy" /></span></div>
              <h3>{{ m.name }}</h3>
              <p class="member__role">{{ m.role }}</p>
              @if (m.bio) { <p class="member__bio">{{ m.bio }}</p> }
              <div class="member__links">
                @for (l of m.links; track l.network) {
                  <a class="member__net" [href]="l.url" target="_blank" rel="noopener noreferrer"
                     [attr.aria-label]="net(l.network).label + ' — ' + m.name" [attr.title]="net(l.network).label">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                         stroke-linejoin="round" aria-hidden="true" [innerHTML]="icon(l.network)"></svg>
                  </a>
                }
              </div>
              <!-- Sin href: el navegador no muestra la dirección al pasar el mouse (igual que el email de Contacto) -->
              <a class="member__mail" role="link" tabindex="0" (click)="mailTo(m.email)" (keydown.enter)="mailTo(m.email)"
                 [attr.aria-label]="t().writeTo + ' ' + m.name">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                     stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>
                <span>{{ m.email }}</span>
              </a>
            </article>
          }
        </div>
        <!-- Puntos del carrusel (solo cuando los integrantes no caben a lo ancho) -->
        <div class="dots" [class.is-on]="carousel()" role="tablist" [attr.aria-label]="t().eyebrow">
          @for (m of t().team; track m.slug) {
            <button type="button" class="dot" role="tab" [class.is-on]="slide() === $index" [attr.aria-selected]="slide() === $index"
                    [attr.aria-label]="m.name" (click)="goToSlide($index)"></button>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    /* Integrantes en fila y centrados. Si no caben a lo ancho, la fila pasa a ser un carrusel que avanza solo
       (de a una tarjeta) y también se puede deslizar. Relleno amplio: la sombra de las tarjetas no se corta. */
    .team { display: flex; justify-content: center; gap: 20px; margin: -34px -24px -36px; padding: 38px 24px 42px;
      overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: 24px; scrollbar-width: none; }
    .team::-webkit-scrollbar { display: none; }
    /* carrusel: las tarjetas entran y salen difuminándose por los bordes, sin corte recto */
    .team.is-carousel { justify-content: flex-start;
      -webkit-mask-image: linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent);
      mask-image: linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent); }
    .member { flex: 0 0 clamp(230px, calc((100% - 60px) / 4), 290px); scroll-snap-align: start; }
    @media (max-width: 1100px) and (min-width: 721px) { .member { flex-basis: clamp(320px, calc((100% - 20px) / 2), 440px); } }

    /* Tarjeta en relieve (neomorfismo), como las de Servicios */
    .member { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 22px 18px 18px;
      background: var(--card-bg); border-radius: var(--radius); box-shadow: var(--card-shadow);
      transition: transform 350ms ease, box-shadow 350ms ease; }
    /* Al pasar el mouse: la tarjeta se acerca y sube, su sombra se agranda y la foto crece un poco */
    .member:hover { transform: perspective(900px) translateZ(30px) translateY(-8px);
      box-shadow: var(--neo-bevel), -14px -14px 30px var(--neo-hi), 20px 24px 44px var(--neo-lo), var(--shadow-hover); }
    /* la foto se acerca dentro de su círculo (como un zoom), sin salirse del marco */
    .member__photo img { transition: scale 500ms cubic-bezier(.2, .8, .2, 1); }
    .member:hover .member__photo img { scale: 1.22; }
    .member:hover h3 { color: var(--rust-text); }
    .member h3 { transition: color 300ms ease; }
    /* Al llegar a la sección, las tarjetas suben una tras otra (una sola vez) */
    .team:not(.is-in) .member { opacity: 0; translate: 0 26px; }
    .team.is-in .member { animation: member-in 650ms cubic-bezier(.2, .8, .2, 1) calc(var(--i) * 110ms) both; }
    @keyframes member-in { from { opacity: 0; translate: 0 26px; } }

    /* Foto en un marco hundido, como un cuenco */
    .member__photo { width: clamp(84px, 13vh, 112px); aspect-ratio: 1; border-radius: 50%; padding: 6px; margin-bottom: 12px;
      background: var(--input-bg); box-shadow: inset 5px 5px 10px rgba(84, 102, 134, .3), inset -5px -5px 10px rgba(255, 255, 255, .95); }
    :host-context([data-theme='dark']) .member__photo { box-shadow: inset 5px 5px 11px rgba(0, 0, 0, .75), inset -4px -4px 10px rgba(150, 170, 205, .09); }
    .member__pic { display: block; width: 100%; height: 100%; border-radius: 50%; overflow: hidden; }
    .member__photo img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block;
      box-shadow: 0 2px 6px rgba(16, 24, 40, .18); }

    .member h3 { margin: 0; font-size: 1.02rem; color: var(--heading); font-variant-caps: small-caps; letter-spacing: .02em; text-shadow: var(--neo-text); }
    .member__role { margin: 3px 0 0; font-size: .8rem; font-weight: 600; color: var(--teal); }
    .member__bio { margin: 8px 0 0; font-size: .78rem; line-height: 1.45; color: var(--muted); }

    .member__links { display: flex; gap: 10px; justify-content: center; margin-top: auto; padding-top: 14px; }
    /* Botones de redes: en relieve; al pasar el mouse, color; al presionar, se hunden */
    .member__net { width: 34px; height: 34px; border-radius: 8px; display: grid; place-items: center; color: var(--heading);
      background-color: var(--surface); background-image: var(--nav-tube); border: 1px solid var(--line);
      box-shadow: var(--tube-inset), var(--neo-bevel), var(--neo-raise-sm); transition: color .2s, border-color .2s, box-shadow .25s, transform .25s; }
    .member__net:hover { color: var(--teal); border-color: var(--teal); transform: translateY(-1px); }
    .member__net:active { box-shadow: var(--neo-press); transform: none; transition-duration: 90ms; }

    .member__mail { display: inline-flex; align-items: center; gap: 6px; margin-top: 12px; font-size: .8rem; font-weight: 600;
      color: var(--heading); cursor: pointer; border-radius: 8px; padding: 2px 6px; transition: color .2s;
      white-space: nowrap; max-width: 100%; } /* el email siempre en una sola línea */
    .member__mail span { overflow: hidden; text-overflow: ellipsis; }
    .member__mail svg { color: var(--rust); flex: none; }
    .member__mail:hover { color: var(--teal); }

    /* Pantallas bajas (notebooks de 768 px o menos de alto): la frase se mantiene, en 2 líneas como máximo,
       y la tarjeta se compacta (foto, márgenes) para que la sección quepa sin scroll */
    @media (max-height: 800px) and (min-width: 721px) {
      .member { padding: 16px 16px 14px; }
      .member__photo { width: 80px; margin-bottom: 8px; }
      .member__bio { margin-top: 5px; font-size: .74rem; line-height: 1.35;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .member__links { padding-top: 10px; }
      .member__mail { margin-top: 8px; }
    }
    @media (max-height: 740px) and (min-width: 721px) { .member__photo { width: 68px; } .member__links { padding-top: 8px; } }

    /* Tablet (2 columnas): tarjetas horizontales, foto a la izquierda y datos a la derecha, para que la sección
       quepa en la pantalla sin perder la frase de cada integrante */
    @media (max-width: 1100px) and (min-width: 721px) {
      .member { display: grid; grid-template-columns: auto 1fr; column-gap: 18px; align-items: center; text-align: left; padding: 18px 20px; }
      .member__photo { grid-row: 1 / span 5; align-self: center; width: clamp(84px, 10vw, 110px); margin: 0; }
      .member > :not(.member__photo) { grid-column: 2; }
      .member__bio { margin-top: 6px; }
      .member__links { justify-content: flex-start; padding-top: 10px; margin-top: 0; }
      .member__mail { margin-top: 8px; padding-inline: 0; justify-self: start; }
    }

    .dots { display: none; }
    /* En celular: carrusel horizontal (como Servicios) */
    @media (max-width: 720px) {
      .team { gap: 14px; }
      .member { flex-basis: 78%; }
      .member:hover { transform: none; }
    }
    .dots.is-on { display: flex; justify-content: center; gap: 4px; margin-top: 6px; }
    @media (min-width: 0px) {
      .dot { width: 28px; height: 28px; padding: 0; border: 0; background: none; cursor: pointer; display: grid; place-items: center; }
      .dot::before { content: ''; width: 8px; height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--muted) 45%, transparent);
        box-shadow: inset 1px 1px 2px var(--neo-lo), inset -1px -1px 2px var(--neo-hi); transition: width 300ms ease, background-color 300ms ease; }
      .dot.is-on::before { width: 22px; background: var(--rust); box-shadow: var(--neo-bevel-color); }
    }
  `,
})
export class About {
  private i18n = inject(I18nService);
  private sanitizer = inject(DomSanitizer);
  private scroll = inject(SmoothScrollService);
  t = () => this.i18n.t().about;

  private teamEl = viewChild<ElementRef<HTMLElement>>('team');
  /** Las tarjetas aparecen al llegar a la sección por primera vez */
  shown = signal(false);
  slide = signal(0);
  /** Los integrantes no caben a lo ancho: carrusel automático */
  carousel = signal(false);
  hovering = false;
  private pauseUntil = 0;

  constructor() {
    effect(() => { if (this.scroll.active() === 'nosotros') this.shown.set(true); });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      // ¿Caben todos? (ancho de las tarjetas + separaciones vs. ancho disponible); se vuelve a medir al cambiar
      // el tamaño de la pantalla o la cantidad de integrantes
      const check = () => {
        const el = this.teamEl()?.nativeElement;
        if (!el) return;
        const cards = [...el.children] as HTMLElement[];
        const cs = getComputedStyle(el);
        const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const need = cards.reduce((w, c) => w + c.offsetWidth, 0) + parseFloat(cs.columnGap || '0') * Math.max(0, cards.length - 1);
        const over = need > avail + 1;
        if (over !== this.carousel()) { this.carousel.set(over); if (!over) el.scrollTo({ left: 0 }); }
      };
      const ro = new ResizeObserver(() => requestAnimationFrame(check));
      const mo = new MutationObserver(() => requestAnimationFrame(check));
      const el = this.teamEl()?.nativeElement;
      if (el) { ro.observe(el); mo.observe(el, { childList: true }); }
      check();
      // Avance automático: una tarjeta cada 3,5 s mientras se ve la sección; al final vuelve al principio.
      // Se detiene con el mouse encima y unos segundos después de que el usuario la mueva.
      const timer = setInterval(() => {
        const el = this.teamEl()?.nativeElement;
        if (!el || !this.carousel() || this.hovering || performance.now() < this.pauseUntil
            || this.scroll.active() !== 'nosotros' || document.hidden) return;
        const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
        this.goToSlide(atEnd ? 0 : this.slide() + 1, false);
      }, 3500);
      destroyRef.onDestroy(() => { ro.disconnect(); mo.disconnect(); clearInterval(timer); });
    });
  }

  /** El usuario movió el carrusel: el avance automático espera */
  userMoved() { this.pauseUntil = performance.now() + 6000; }

  net(key: string) { return NETWORKS[key] ?? NETWORKS['web']; }

  private icons = new Map<string, SafeHtml>();
  /** Los íconos son constantes del código (no vienen de la base): se pueden insertar como SVG */
  icon(key: string): SafeHtml {
    let v = this.icons.get(key);
    if (!v) { v = this.sanitizer.bypassSecurityTrustHtml(this.net(key).svg); this.icons.set(key, v); }
    return v;
  }

  mailTo(email: string) { window.location.href = `mailto:${email}`; }

  onTeamScroll() {
    const el = this.teamEl()?.nativeElement;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const second = first.nextElementSibling as HTMLElement | null;
    const step = second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
    // al final del recorrido se marca el último punto (las últimas tarjetas pueden no llegar al borde izquierdo)
    const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    this.slide.set(atEnd ? el.children.length - 1 : Math.round(el.scrollLeft / step));
  }

  goToSlide(i: number, byUser = true) {
    if (byUser) this.userMoved();
    const el = this.teamEl()?.nativeElement;
    const card = el?.children[i] as HTMLElement | undefined;
    const first = el?.firstElementChild as HTMLElement | null;
    if (el && card && first) el.scrollTo({ left: card.offsetLeft - first.offsetLeft, behavior: 'smooth' });
  }
}
