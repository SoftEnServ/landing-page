import { Component, computed, effect, inject, signal } from '@angular/core';
import { ThemeService } from '../../core/theme.service';
import { AdminApi } from '../../core/admin-api.service';
import { AdminTeam } from './admin-team';
import { AdminServices } from './admin-services';
import { AdminSettings } from './admin-settings';
import { AdminPrivacy } from './admin-privacy';
import { AdminProjects } from './admin-projects';
import { AdminMessages } from './admin-messages';
import { AdminVisits } from './admin-visits';
import { ADMIN_SUBDOMAIN, mainUrl } from '../../core/subdomain';

/** Un texto editable de la landing (tablas content_fields + content_texts) */
interface Field {
  section: string; field: string; max_len: number; description: string | null;
  es: string | null; en: string | null; updated_at: string | null;
}
/** Estado de edición de un texto en un idioma */
interface Draft { value: string; saved: string; state: 'idle' | 'saving' | 'ok' | 'error'; error?: string }

const SECTION_NAMES: Record<string, string> = {
  hero: 'Inicio', services: 'Servicios', projects: 'Proyectos', about: 'Nosotros', contact: 'Contacto', privacy: 'Privacidad',
};
/** Menú del panel: lo que aún no existe se muestra como "próximamente" */
const MENU = [
  { id: 'texts', label: 'Textos', ready: true },
  { id: 'services', label: 'Servicios', ready: true },
  { id: 'projects', label: 'Proyectos', ready: true },
  { id: 'team', label: 'Equipo', ready: true },
  { id: 'messages', label: 'Mensajes', ready: true },
  { id: 'visits', label: 'Visitas', ready: true },
  { id: 'settings', label: 'Empresa', ready: true },
  { id: 'privacy', label: 'Privacidad', ready: true },
];

/**
 * Panel de administración (admin.softenserv.cl; en local, /admin).
 * Se entra con el pase de un solo uso que deja la landing en la dirección (#ticket=…): se canjea por una sesión
 * que se guarda solo en esta pestaña (sessionStorage) y vence tras 8 horas sin uso. Todo lo valida el servidor.
 */
@Component({
  selector: 'app-admin',
  imports: [AdminTeam, AdminServices, AdminSettings, AdminPrivacy, AdminProjects, AdminMessages, AdminVisits],
  template: `
    @switch (auth()) {
      @case ('checking') { <div class="center"><p class="muted">Verificando acceso…</p></div> }
      @case ('denied') {
        <div class="center">
          <div class="denied">
            <h1><span class="tall">Acceso Restringido</span></h1>
            <a class="btn btn--primary denied__back" [href]="site" aria-label="Volver al sitio">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"
                   stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
            </a>
          </div>
        </div>
      }
      @case ('ok') {
        <div class="shell">
          <header class="bar">
            <img class="bar__logo" [src]="theme.theme() === 'dark' ? 'assets/logo-ses-blanco.svg' : 'assets/logo-ses.svg'" alt="SoftEnServ" height="22" />
            <span class="bar__title"><span class="tall">Administración</span></span>
            <span class="bar__space"></span>
            <button type="button" class="icon-btn" (click)="theme.toggle()" [attr.aria-label]="theme.theme() === 'dark' ? 'Modo claro' : 'Modo oscuro'">
              @if (theme.theme() === 'dark') {
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
              } @else {
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
              }
            </button>
            <a class="btn btn--ghost bar__btn" [href]="site" target="_blank" rel="noopener">Ver sitio</a>
            <button type="button" class="btn btn--ghost bar__btn" (click)="logout()">Salir</button>
          </header>

          <nav class="menu" aria-label="Secciones del panel">
            @for (m of menu; track m.id) {
              <button type="button" class="menu__item" [class.is-on]="m.id === view()" [disabled]="!m.ready" (click)="view.set(m.id)">
                {{ m.label }} @if (!m.ready) { <small>próximamente</small> }
              </button>
            }
          </nav>

          <main class="main">
            @if (view() === 'team') {
              <app-admin-team />
            } @else if (view() === 'services') {
              <app-admin-services />
            } @else if (view() === 'settings') {
              <app-admin-settings />
            } @else if (view() === 'privacy') {
              <app-admin-privacy />
            } @else if (view() === 'projects') {
              <app-admin-projects />
            } @else if (view() === 'messages') {
              <app-admin-messages />
            } @else if (view() === 'visits') {
              <app-admin-visits />
            } @else {
            <div class="head">
              <h1><span class="tall">Textos de la página</span></h1>
              <p class="muted">Títulos, subtítulos y textos de cada sección, en español e inglés. Cada texto tiene un largo
                máximo; los cambios se ven en la página al recargarla.</p>
            </div>

            @if (loadError()) { <p class="notice">No se pudieron cargar los textos. Recarga la página.</p> }

            @for (g of groups(); track g.section) {
              <section class="group">
                <h2>{{ g.name }}</h2>
                @for (f of g.fields; track f.field) {
                  <article class="item">
                    <div class="item__head">
                      <h3>{{ f.description || f.field }}</h3>
                      <code>{{ f.section }}.{{ f.field }}</code>
                    </div>
                    <div class="item__langs">
                      @for (lang of langs; track lang) {
                        @let d = draft(f, lang);
                        <label class="lang">
                          <span class="lang__top">
                            <span class="lang__code">{{ lang === 'es' ? 'Español' : 'Inglés' }}</span>
                            <span class="count" [class.is-over]="d.value.length > f.max_len">{{ d.value.length }} / {{ f.max_len }}</span>
                          </span>
                          <textarea [rows]="f.max_len > 80 ? 3 : 1" [value]="d.value" (input)="edit(f, lang, $event)"
                                    (keydown)="onKey(f, lang, $event)" [class.invalid]="d.state === 'error'"></textarea>
                          <span class="lang__foot">
                            <span class="state" [class.is-err]="d.state === 'error'">
                              @switch (d.state) {
                                @case ('saving') { Guardando… }
                                @case ('ok') { ✓ Guardado }
                                @case ('error') { {{ d.error }} }
                                @default { @if (d.value !== d.saved) { Sin guardar } }
                              }
                            </span>
                            <span class="actions">
                              @if (d.value !== d.saved) {
                                <button type="button" class="link" (click)="revert(f, lang)">Deshacer</button>
                              }
                              <button type="button" class="btn btn--primary btn--sm" [disabled]="d.value === d.saved || d.state === 'saving'"
                                      (click)="save(f, lang)">Guardar</button>
                            </span>
                          </span>
                        </label>
                      }
                    </div>
                  </article>
                }
              </section>
            }
            }
          </main>
        </div>
      }
    }
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: var(--bg); color: var(--ink); }
    .muted { color: var(--muted); }
    .tall { display: inline-block; }
    .center { min-height: 100vh; display: grid; place-items: center; padding: 24px; }
    .denied { max-width: 440px; text-align: center; display: grid; justify-items: center; gap: 12px; padding: 36px 32px;
      background: var(--surface); border-radius: 28px; box-shadow: var(--neo-bevel), var(--neo-raise), var(--shadow); }
    .denied h1 { margin: 0; font-size: 1.5rem; color: var(--heading); font-variant-caps: small-caps; }
    .denied p { margin: 0; }
    .denied__back { width: 48px; height: 48px; padding: 0; border-radius: 50%; display: grid; place-items: center; }
    .denied__icon { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; color: var(--surface);
      background: var(--rust); box-shadow: var(--neo-bevel-color), var(--neo-raise-sm); }

    .shell { display: grid; grid-template-columns: 220px 1fr; grid-template-rows: auto 1fr; min-height: 100vh; }
    .bar { grid-column: 1 / -1; position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: 12px;
      padding: 12px clamp(14px, 3vw, 28px); background-color: var(--surface); background-image: var(--nav-tube);
      box-shadow: var(--nav-neo, 0 6px 16px rgba(16, 24, 40, .12)); }
    .bar__logo { height: 22px; width: auto; }
    .bar__title { font-weight: 700; color: var(--teal); font-variant-caps: small-caps; letter-spacing: .06em; font-size: 1.05rem;
      padding-left: 12px; border-left: 1px solid var(--line); }
    .bar__space { flex: 1; }
    .bar__btn { padding: 8px 14px; font-size: .85rem; }
    .icon-btn { width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center; cursor: pointer; color: var(--heading);
      background: var(--surface); border: 1px solid var(--line); box-shadow: var(--neo-bevel), var(--neo-raise-sm); }
    .icon-btn:active { box-shadow: var(--neo-press); }

    .menu { display: flex; flex-direction: column; gap: 8px; padding: 24px 14px; position: sticky; top: 64px; align-self: start; }
    .menu__item { text-align: left; padding: 10px 14px; border-radius: 12px; border: 1px solid transparent; background: none;
      color: var(--heading); font: inherit; font-weight: 600; cursor: pointer; display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
    .menu__item small { font-weight: 500; font-size: .68rem; color: var(--muted); }
    .menu__item:disabled { cursor: default; opacity: .6; }
    .menu__item.is-on { background: var(--surface); border-color: var(--line); box-shadow: var(--input-depth); color: var(--rust-text, var(--rust)); }

    .main { padding: clamp(18px, 3vw, 36px) clamp(14px, 3vw, 40px) 60px; max-width: 1100px; }
    .head h1 { margin: 0; font-size: 1.7rem; color: var(--heading); font-variant-caps: small-caps; }
    .head p { margin: 6px 0 0; max-width: 680px; }
    .notice { padding: 16px; border-radius: 14px; border: 1px dashed var(--danger); color: var(--danger); }

    .group { margin-top: 30px; }
    .group h2 { margin: 0 0 12px; font-size: 1.15rem; color: var(--rust); font-variant-caps: small-caps; letter-spacing: .04em; }
    .item { padding: 16px 18px; margin-bottom: 14px; border-radius: 20px; background: var(--card-bg); box-shadow: var(--card-shadow); }
    .item__head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
    .item h3 { margin: 0; font-size: .95rem; color: var(--heading); }
    .item code { font-size: .72rem; color: var(--muted); }
    .item__langs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }

    .lang { display: grid; gap: 6px; font-weight: 400; }
    .lang__top, .lang__foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 26px; }
    .lang__code { font-size: .74rem; font-weight: 700; color: var(--teal); text-transform: uppercase; letter-spacing: .06em; }
    .count { font-size: .74rem; color: var(--muted); font-variant-numeric: tabular-nums; }
    .count.is-over { color: var(--danger); font-weight: 700; }
    textarea { box-sizing: border-box; width: 100%; resize: vertical; padding: 10px 12px; border-radius: 12px; font: inherit; font-size: .9rem;
      line-height: 1.45; color: var(--ink); background: var(--input-bg); border: 1px solid var(--input-line); box-shadow: var(--input-depth); }
    textarea:focus { outline: none; box-shadow: var(--input-depth-focus); }
    textarea.invalid { box-shadow: var(--input-depth-error); }
    .state { font-size: .76rem; color: var(--teal); font-weight: 600; }
    .state.is-err { color: var(--danger); }
    .actions { display: flex; align-items: center; gap: 10px; }
    .link { background: none; border: 0; padding: 0; font: inherit; font-size: .78rem; color: var(--muted); text-decoration: underline; cursor: pointer; }
    .btn--sm { padding: 6px 14px; font-size: .8rem; }
    .btn:disabled { opacity: .45; cursor: default; box-shadow: none; transform: none; }

    @media (max-width: 860px) {
      .shell { grid-template-columns: 1fr; }
      .menu { position: static; flex-direction: row; overflow-x: auto; padding: 12px 14px 0; scrollbar-width: none; }
      .menu__item { flex: none; }
      .menu__item small { display: none; }
      .item__langs { grid-template-columns: 1fr; }
      .bar__title { display: none; }
    }
  `,
})
export class Admin {
  private api = inject(AdminApi);
  theme = inject(ThemeService);
  readonly site = mainUrl().replace(`//${ADMIN_SUBDOMAIN}.`, '//');
  readonly menu = MENU;
  readonly langs = ['es', 'en'] as const;

  auth = signal<'checking' | 'ok' | 'denied'>('checking');
  /** Sección del panel a la vista */
  view = signal('texts');
  fields = signal<Field[]>([]);
  loadError = signal(false);
  private drafts = signal<Record<string, Draft>>({});

  groups = computed(() => {
    const out: { section: string; name: string; fields: Field[] }[] = [];
    for (const f of this.fields()) {
      let g = out.find((x) => x.section === f.section);
      if (!g) out.push((g = { section: f.section, name: SECTION_NAMES[f.section] ?? f.section, fields: [] }));
      g.fields.push(f);
    }
    return out;
  });

  constructor() {
    document.title = 'Administración · SoftEnServ';
    // El panel no debe aparecer en buscadores
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    // Sesión vencida o cerrada en cualquier llamada: pantalla de acceso restringido
    effect(() => { if (this.api.denied()) this.auth.set('denied'); });
    void this.start();
  }

  private async start() {
    const ticket = new URLSearchParams(location.hash.slice(1)).get('ticket');
    if (ticket) history.replaceState(null, '', location.pathname); // el pase no queda en la barra ni en el historial
    if (!(await this.api.startSession(ticket))) return;
    this.auth.set('ok');
    await this.load();
  }

  private async load() {
    try {
      const rows = await this.api.get<Field[]>('/content');
      this.fields.set(rows);
      const d: Record<string, Draft> = {};
      for (const f of rows) for (const l of this.langs) {
        const v = f[l] ?? '';
        d[`${f.section}.${f.field}.${l}`] = { value: v, saved: v, state: 'idle' };
      }
      this.drafts.set(d);
    } catch { if (!this.api.denied()) this.loadError.set(true); }
  }

  private key(f: Field, lang: string) { return `${f.section}.${f.field}.${lang}`; }
  draft(f: Field, lang: string): Draft { return this.drafts()[this.key(f, lang)] ?? { value: '', saved: '', state: 'idle' }; }
  private patch(f: Field, lang: string, p: Partial<Draft>) {
    const k = this.key(f, lang);
    this.drafts.update((d) => ({ ...d, [k]: { ...d[k], ...p } }));
  }

  edit(f: Field, lang: string, e: Event) {
    this.patch(f, lang, { value: (e.target as HTMLTextAreaElement).value, state: 'idle', error: undefined });
  }
  revert(f: Field, lang: string) { this.patch(f, lang, { value: this.draft(f, lang).saved, state: 'idle', error: undefined }); }

  /** Ctrl/Cmd + S o Ctrl + Enter guardan ese texto */
  onKey(f: Field, lang: string, e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) { e.preventDefault(); void this.save(f, lang); }
  }

  async save(f: Field, lang: string) {
    const d = this.draft(f, lang);
    if (d.value === d.saved || d.state === 'saving') return;
    this.patch(f, lang, { state: 'saving' });
    try {
      const r = await this.api.put<{ value: string }>(
        `/content/${encodeURIComponent(f.section)}/${encodeURIComponent(f.field)}/${lang}`, { value: d.value });
      this.patch(f, lang, { value: r.value, saved: r.value, state: 'ok' });
      setTimeout(() => { if (this.draft(f, lang).state === 'ok') this.patch(f, lang, { state: 'idle' }); }, 2500);
    } catch (err) {
      if (this.api.denied()) return;
      this.patch(f, lang, { state: 'error', error: AdminApi.message(err) });
    }
  }

  async logout() {
    try { await this.api.post('/logout', {}); } catch { /* igual se sale */ }
    this.api.clear();
  }
}
