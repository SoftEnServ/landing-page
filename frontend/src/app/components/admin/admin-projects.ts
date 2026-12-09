import { Component, inject, signal } from '@angular/core';
import { AdminApi } from '../../core/admin-api.service';
import { DEMOS } from '../demo/demo';

/** Proyecto tal como lo entrega la API (GET /api/admin/projects) */
interface Project {
  id: number; slug: string; active: boolean; sort_order: number; status: string; progress: number; client: string;
  technologies: string[]; repo_url: string | null; demo_url: string | null;
  title_en: string; summary_en: string; category_en: string; title_es: string; summary_es: string; category_es: string;
}
interface Form {
  active: boolean; status: string; progress: number; client: string; technologies: string; repo_url: string; demo_url: string;
  title_es: string; title_en: string; summary_es: string; summary_en: string; category_es: string; category_en: string;
}
interface Row { p: Project; form: Form; saved: string; state: 'idle' | 'saving' | 'ok' | 'error'; error?: string; confirmDelete?: boolean }

const toForm = (p: Project): Form => ({
  active: p.active, status: p.status, progress: p.progress, client: p.client, technologies: (p.technologies ?? []).join(', '),
  repo_url: p.repo_url ?? '', demo_url: p.demo_url ?? '',
  title_es: p.title_es, title_en: p.title_en, summary_es: p.summary_es, summary_en: p.summary_en, category_es: p.category_es, category_en: p.category_en,
});

/**
 * Panel → Proyectos: los proyectos del carrusel de la sección Proyectos. Título, categoría y resumen (español e
 * inglés), estado, avance, tipo de cliente, tecnologías, enlaces, visible u oculto y orden (↑ ↓, al instante).
 */
@Component({
  selector: 'app-admin-projects',
  styleUrl: './admin-shared.css',
  template: `
    <div class="head">
      <h1><span class="tall">Proyectos</span></h1>
      <p class="muted">Proyectos del carrusel de la sección Proyectos, en el orden en que aparecen. Los ocultos no se muestran.
        En la tarjeta se ven el título, la categoría y el resumen.</p>
    </div>

    @if (loadError()) { <p class="notice">No se pudieron cargar los proyectos. Recarga la página.</p> }
    @if (!rows().length && !loadError()) { <p class="muted">Aún no hay proyectos.</p> }

    @for (r of rows(); track r.p.id; let i = $index; let first = $first; let last = $last) {
      <article class="item" [class.is-hidden]="!r.form.active">
        <div class="item__side">
          <span class="pos">{{ i + 1 }}</span>
          <button type="button" class="arrow" [disabled]="first || busy()" (click)="move(i, -1)" aria-label="Subir una posición">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
          </button>
          <button type="button" class="arrow" [disabled]="last || busy()" (click)="move(i, 1)" aria-label="Bajar una posición">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
        </div>
        <div class="item__body">
          <div class="top">
            <span class="slug">{{ r.p.slug }}
              @if (hasDemo(r.p.slug)) { <em class="badge">con maqueta de demo</em> }
            </span>
            <label class="switch" title="Mostrar en la página">
              <input type="checkbox" [checked]="r.form.active" (change)="setBool(r, 'active', $event)" />
              <span class="switch__track" aria-hidden="true"></span>
              <span class="switch__txt">{{ r.form.active ? 'Visible' : 'Oculto' }}</span>
            </label>
          </div>
          <div class="grid2">
            @for (l of langs; track l.code) {
              <div class="lang">
                <label class="f"><span>Título ({{ l.name }}) <small [class.over]="v(r, 'title', l.code).length > 160">{{ v(r, 'title', l.code).length }}/160</small></span>
                  <input type="text" [value]="v(r, 'title', l.code)" (input)="set(r, 'title_' + l.code, $event)" /></label>
                <label class="f"><span>Categoría ({{ l.name }}) <small [class.over]="v(r, 'category', l.code).length > 60">{{ v(r, 'category', l.code).length }}/60</small></span>
                  <input type="text" [value]="v(r, 'category', l.code)" (input)="set(r, 'category_' + l.code, $event)" placeholder="Web, Sistemas, Móvil…" /></label>
                <label class="f"><span>Resumen ({{ l.name }}) <small [class.over]="v(r, 'summary', l.code).length > 300">{{ v(r, 'summary', l.code).length }}/300</small></span>
                  <textarea rows="3" [value]="v(r, 'summary', l.code)" (input)="set(r, 'summary_' + l.code, $event)"></textarea></label>
              </div>
            }
          </div>
          <div class="grid4">
            <label class="f"><span>Estado</span>
              <select [value]="r.form.status" (change)="set(r, 'status', $event)">
                @for (s of statuses; track s.id) { <option [value]="s.id" [selected]="s.id === r.form.status">{{ s.label }}</option> }
              </select></label>
            <label class="f"><span>Avance <small>{{ r.form.progress }}%</small></span>
              <input type="range" min="0" max="100" step="5" [value]="r.form.progress" (input)="setNum(r, 'progress', $event)" /></label>
            <label class="f"><span>Cliente</span>
              <select [value]="r.form.client" (change)="set(r, 'client', $event)">
                <option value="empresa" [selected]="r.form.client === 'empresa'">Empresa</option>
                <option value="persona" [selected]="r.form.client === 'persona'">Persona</option>
              </select></label>
            <label class="f"><span>Tecnologías <small>separadas por coma</small></span>
              <input type="text" [value]="r.form.technologies" (input)="set(r, 'technologies', $event)" placeholder="Angular, Node.js, PostgreSQL" /></label>
          </div>
          <div class="grid2">
            <label class="f"><span>Repositorio <small>opcional</small></span>
              <input type="url" maxlength="500" [value]="r.form.repo_url" (input)="set(r, 'repo_url', $event)" placeholder="https://github.com/…" /></label>
            <label class="f"><span>Demo externa <small>opcional</small></span>
              <input type="url" maxlength="500" [value]="r.form.demo_url" (input)="set(r, 'demo_url', $event)" placeholder="https://…" /></label>
          </div>
          <div class="foot">
            <span class="state" [class.is-err]="r.state === 'error'">
              @switch (r.state) {
                @case ('saving') { Guardando… }
                @case ('ok') { ✓ Guardado }
                @case ('error') { {{ r.error }} }
                @default { @if (dirty(r)) { Sin guardar } }
              }
            </span>
            <span class="actions">
              @if (r.confirmDelete) {
                <span class="confirm">¿Eliminar este proyecto?</span>
                <button type="button" class="link" (click)="r.confirmDelete = false; touch()">No</button>
                <button type="button" class="btn btn--danger btn--sm" (click)="remove(r)">Sí, eliminar</button>
              } @else {
                <button type="button" class="link link--danger" (click)="r.confirmDelete = true; touch()">Eliminar</button>
                @if (dirty(r)) { <button type="button" class="link" (click)="revert(r)">Deshacer</button> }
                <button type="button" class="btn btn--primary btn--sm" [disabled]="!dirty(r) || r.state === 'saving'" (click)="save(r)">Guardar</button>
              }
            </span>
          </div>
        </div>
      </article>
    }

    <form class="new" (submit)="$event.preventDefault(); create()">
      <span class="new__title">Agregar proyecto</span>
      <input type="text" maxlength="160" placeholder="Nombre del proyecto" [value]="newTitle()" (input)="newTitle.set(val($event))" aria-label="Nombre" />
      <button type="submit" class="btn btn--primary btn--sm" [disabled]="!newTitle().trim() || busy()">Agregar</button>
      @if (newError()) { <span class="state is-err">{{ newError() }}</span> }
    </form>
  `,
  styles: `
    .lang { display: grid; gap: 10px; align-content: start; }
    .grid4 { display: grid; grid-template-columns: 1fr 1fr 1fr 2fr; gap: 10px 14px; align-items: end; }
    .slug { flex: 1; font-family: ui-monospace, monospace; font-size: .8rem; color: var(--muted); }
    .badge { margin-left: 8px; font-style: normal; font-family: inherit; font-size: .7rem; font-weight: 700; color: var(--teal);
      padding: 2px 8px; border-radius: 10px; border: 1px solid var(--teal); }
    input[type='range'] { width: 100%; accent-color: var(--rust); }
    @media (max-width: 860px) { .grid4 { grid-template-columns: 1fr 1fr; } }
  `,
})
export class AdminProjects {
  private api = inject(AdminApi);
  readonly langs = [{ code: 'es', name: 'español' }, { code: 'en', name: 'inglés' }];
  readonly statuses = [{ id: 'planificado', label: 'Planificado' }, { id: 'en_progreso', label: 'En progreso' }, { id: 'completado', label: 'Completado' }];

  rows = signal<Row[]>([]);
  loadError = signal(false);
  busy = signal(false);
  newTitle = signal('');
  newError = signal('');

  constructor() { void this.load(); }

  private async load() {
    try { this.rows.set((await this.api.get<Project[]>('/projects')).map((p) => this.row(p))); }
    catch { if (!this.api.denied()) this.loadError.set(true); }
  }
  private row(p: Project): Row { const form = toForm(p); return { p, form, saved: JSON.stringify(form), state: 'idle' }; }

  /** Las maquetas de demo existen solo para algunos proyectos (frontend/src/app/components/demo) */
  hasDemo(slug: string) { return (DEMOS as readonly string[]).includes(slug); }
  touch() { this.rows.update((r) => [...r]); }
  val(e: Event) { return (e.target as HTMLInputElement).value; }
  v(r: Row, f: string, lang: string) { return (r.form as any)[`${f}_${lang}`] as string; }
  dirty(r: Row) { return JSON.stringify(r.form) !== r.saved; }
  set(r: Row, key: string, e: Event) { (r.form as any)[key] = (e.target as HTMLInputElement).value; r.state = 'idle'; this.touch(); }
  setNum(r: Row, key: string, e: Event) { (r.form as any)[key] = Number((e.target as HTMLInputElement).value); r.state = 'idle'; this.touch(); }
  setBool(r: Row, key: string, e: Event) { (r.form as any)[key] = (e.target as HTMLInputElement).checked; r.state = 'idle'; this.touch(); }
  revert(r: Row) { r.form = JSON.parse(r.saved); r.state = 'idle'; r.error = undefined; this.touch(); }

  async save(r: Row) {
    r.state = 'saving'; this.touch();
    try {
      const p = await this.api.put<Project>(`/projects/${r.p.id}`, r.form);
      Object.assign(r, this.row(p), { state: 'ok' }); this.touch();
      setTimeout(() => { if (r.state === 'ok') { r.state = 'idle'; this.touch(); } }, 2500);
    } catch (err) {
      if (this.api.denied()) return;
      r.state = 'error'; r.error = AdminApi.message(err); this.touch();
    }
  }

  async move(i: number, dir: -1 | 1) {
    const list = [...this.rows()];
    [list[i], list[i + dir]] = [list[i + dir], list[i]];
    this.rows.set(list);
    this.busy.set(true);
    try { await this.api.put('/projects/order', { ids: list.map((r) => r.p.id) }); }
    catch { if (!this.api.denied()) await this.load(); }
    finally { this.busy.set(false); }
  }

  async remove(r: Row) {
    try { await this.api.delete(`/projects/${r.p.id}`); this.rows.update((l) => l.filter((x) => x !== r)); }
    catch { if (!this.api.denied()) { r.state = 'error'; r.error = 'No se pudo eliminar'; r.confirmDelete = false; this.touch(); } }
  }

  async create() {
    this.newError.set(''); this.busy.set(true);
    try {
      const p = await this.api.post<Project>('/projects', { title: this.newTitle() });
      this.rows.update((l) => [...l, this.row(p)]); this.newTitle.set('');
    } catch (err) { if (!this.api.denied()) this.newError.set(AdminApi.message(err)); }
    finally { this.busy.set(false); }
  }
}
