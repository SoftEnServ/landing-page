import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { I18nService } from '../../core/i18n.service';
import { VisitService } from '../../core/visit.service';

/** Política de privacidad tal como la entrega la API (GET /api/privacy?lang=…, tabla privacy_sections). */
interface Policy { version: string | null; updatedOn: string | null; sections: { heading: string; body: string }[] }
type State = { loading: boolean; error: boolean; data: Policy | null };

/**
 * Página de privacidad (/privacy): la política de tratamiento de datos personales, que viene de la base de
 * datos, con su versión y fecha. Al final, un botón para no registrar las visitas desde este navegador.
 */
@Component({
  selector: 'app-privacy',
  template: `
    <section id="privacidad" class="section section--page">
      <div class="engineer-bg" aria-hidden="true"></div>
      <div class="container privacy">
        <div class="section__head">
          <span class="eyebrow"><span class="tall">{{ t().eyebrow }}</span></span>
          <h2>{{ t().title }}</h2>
          <p>{{ t().lead }}</p>
          @if (state().data; as p) {
            <p class="meta">{{ t().version }} {{ p.version }} · {{ t().updated }} {{ date(p.updatedOn) }}</p>
          }
        </div>

        <article class="doc">
          @if (state().loading) {
            <p class="notice">{{ t().loading }}</p>
          } @else if (state().error) {
            <p class="notice">{{ t().error }} {{ i18n.contactEmail() }}.</p>
          } @else {
            @for (s of state().data?.sections; track $index) {
              <h3>{{ s.heading }}</h3>
              <p class="doc__text">{{ s.body }}</p>
            }
            <div class="optout">
              <p>{{ off() ? t().visitsOff : t().visitsOn }}</p>
              <button type="button" class="btn btn--ghost" (click)="toggle()">{{ off() ? t().optIn : t().optOut }}</button>
            </div>
          }
        </article>
      </div>
    </section>
  `,
  styles: `
    /* Página larga: scroll normal; el contenido termina sobre el footer fijo */
    .section { padding-top: clamp(28px, 6vh, 56px); padding-bottom: calc(var(--footer-h) + 32px); }
    .privacy { max-width: 900px; }
    .meta { font-size: .8rem; color: var(--muted); margin-top: 4px; }
    /* El texto va en una hoja en relieve (neomorfismo), como el formulario de contacto */
    .doc { background: var(--surface); border-radius: 28px; padding: clamp(22px, 4vw, 44px);
      box-shadow: var(--neo-bevel), var(--neo-raise), var(--shadow); }
    .doc h3 { font-size: 1.05rem; color: var(--heading); font-variant-caps: small-caps; letter-spacing: .02em; margin: 1.6em 0 .5em; }
    .doc h3:first-child { margin-top: 0; }
    .doc__text { white-space: pre-line; margin: 0; font-size: .92rem; line-height: 1.65; color: var(--ink); }
    .notice { margin: 0; color: var(--muted); }
    .optout { margin-top: 2.2em; padding-top: 1.4em; border-top: 1px solid var(--line);
      display: flex; align-items: center; justify-content: space-between; gap: 12px 24px; flex-wrap: wrap; }
    .optout p { margin: 0; font-size: .85rem; color: var(--muted); }
  `,
})
export class Privacy {
  i18n = inject(I18nService);
  private http = inject(HttpClient);
  private visits = inject(VisitService);
  t = () => this.i18n.t().privacy;

  /** Se vuelve a pedir al cambiar de idioma */
  state = toSignal(
    toObservable(this.i18n.lang).pipe(
      switchMap((lang) => this.http.get<Policy>('/api/privacy', { params: { lang } }).pipe(
        map((data): State => ({ loading: false, error: false, data })),
        startWith<State>({ loading: true, error: false, data: null }),
        catchError(() => of<State>({ loading: false, error: true, data: null })),
      )),
    ),
    { initialValue: { loading: true, error: false, data: null } as State },
  );

  off = signal(this.visits.optedOut());
  toggle() { this.visits.setOptOut(!this.off()); this.off.set(!this.off()); }

  /** "2026-11-26" → "26 de noviembre de 2026" / "November 26, 2026" */
  date(iso: string | null) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return new Intl.DateTimeFormat(this.i18n.lang(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
  }
}
