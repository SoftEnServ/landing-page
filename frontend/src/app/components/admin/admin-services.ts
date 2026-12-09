import { Component, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AdminApi } from '../../core/admin-api.service';
import { SERVICE_ICONS } from '../../core/service-icons';

/** Servicio tal como lo entrega la API (GET /api/admin/services) */
interface Service {
  id: number; slug: string; icon: string; sort_order: number; active: boolean;
  title_es: string | null; title_en: string | null; summary_es: string | null; summary_en: string | null;
  details_es: string | null; details_en: string | null;
}
interface Form {
  icon: string; active: boolean; title_es: string; title_en: string; summary_es: string; summary_en: string; details_es: string; details_en: string;
}
interface Row { s: Service; form: Form; saved: string; state: 'idle' | 'saving' | 'ok' | 'error'; error?: string; confirmDelete?: boolean }

const toForm = (s: Service): Form => ({
  icon: s.icon, active: s.active, title_es: s.title_es ?? '', title_en: s.title_en ?? '', summary_es: s.summary_es ?? '',
  summary_en: s.summary_en ?? '', details_es: s.details_es ?? '', details_en: s.details_en ?? '',
});

/**
 * Panel → Servicios: las tarjetas de la sección Servicios. Ícono, título, resumen (en la tarjeta) y detalle (en la
 * ventana que se abre al hacer clic), en español e inglés; visible u oculto; orden (flechas ↑ ↓, se guarda al instante).
 */
@Component({
  selector: 'app-admin-services',
  styleUrl: './admin-shared.css',
  template: `
    <div class="head">
      <h1><span class="tall">Servicios</span></h1>
      <p class="muted">Tarjetas de la sección Servicios, en el orden en que aparecen. El resumen se ve en la tarjeta; el
        detalle, en la ventana que se abre al hacer clic (si está vacío, se muestra el resumen).</p>
    </div>

    @if (loadError()) { <p class="notice">No se pudieron cargar los servicios. Recarga la página.</p> }

    @for (r of rows(); track r.s.id; let i = $index; let first = $first; let last = $last) {
      <article class="item" [class.is-hidden]="!r.form.active">
        <div class="item__side">
          <span class="pos" title="Posición">{{ i + 1 }}</span>
          <button type="button" class="arrow" [disabled]="first || busy()" (click)="move(i, -1)" aria-label="Subir una posición">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
          </button>
          <button type="button" class="arrow" [disabled]="last || busy()" (click)="move(i, 1)" aria-label="Bajar una posición">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
        </div>

        <div class="item__body">
          <div class="top">
            <span class="icon-prev" [innerHTML]="iconSvg(r.form.icon)"></span>
            <label class="f f--icon"><span>Ícono</span>
              <select (change)="set(r, 'icon', $event)">
                @for (ic of icons; track ic.key) { <option [value]="ic.key" [selected]="ic.key === r.form.icon">{{ ic.label }}</option> }
              </select>
            </label>
            <span class="f--grow"></span>
            <label class="switch" title="Mostrar en la página">
              <input type="checkbox" [checked]="r.form.active" (change)="toggle(r, $event)" />
              <span class="switch__track" aria-hidden="true"></span>
              <span class="switch__txt">{{ r.form.active ? 'Visible' : 'Oculto' }}</span>
            </label>
          </div>

          <div class="grid2">
            @for (l of langs; track l.code) {
              <label class="f"><span>Título ({{ l.name }}) <small [class.over]="len(r, 'title', l.code) > 60">{{ len(r, 'title', l.code) }}/60</small></span>
                <input type="text" [value]="val2(r, 'title', l.code)" (input)="set(r, 'title_' + l.code, $event)" /></label>
            }
            @for (l of langs; track l.code) {
              <label class="f"><span>Resumen ({{ l.name }}) <small [class.over]="len(r, 'summary', l.code) > 200">{{ len(r, 'summary', l.code) }}/200</small></span>
                <textarea rows="2" [value]="val2(r, 'summary', l.code)" (input)="set(r, 'summary_' + l.code, $event)"></textarea></label>
            }
            @for (l of langs; track l.code) {
              <label class="f"><span>Detalle ({{ l.name }}, opcional) <small [class.over]="len(r, 'details', l.code) > 1500">{{ len(r, 'details', l.code) }}/1500</small></span>
                <textarea rows="4" [value]="val2(r, 'details', l.code)" (input)="set(r, 'details_' + l.code, $event)"></textarea></label>
            }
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
                <span class="confirm">¿Eliminar «{{ r.s.title_es }}»?</span>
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

    <!-- Nuevo servicio: queda al final y oculto hasta completar sus textos -->
    <form class="new" (submit)="$event.preventDefault(); create()">
      <span class="new__title">Agregar servicio</span>
      <input type="text" maxlength="60" placeholder="Título (español)" [value]="newTitle()" (input)="newTitle.set(val($event))" aria-label="Título" />
      <button type="submit" class="btn btn--primary btn--sm" [disabled]="!newTitle().trim() || busy()">Agregar</button>
      @if (newError()) { <span class="state is-err">{{ newError() }}</span> }
    </form>
  `,
})
export class AdminServices {
  private api = inject(AdminApi);
  private sanitizer = inject(DomSanitizer);
  readonly icons = SERVICE_ICONS;
  readonly langs = [{ code: 'es', name: 'español' }, { code: 'en', name: 'inglés' }];
  private svgs = new Map<string, SafeHtml>(SERVICE_ICONS.map((i) => [i.key, this.sanitizer.bypassSecurityTrustHtml(
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${i.paths}</svg>`)]));

  rows = signal<Row[]>([]);
  loadError = signal(false);
  busy = signal(false);
  newTitle = signal('');
  newError = signal('');

  constructor() { void this.load(); }

  private async load() {
    try { this.rows.set((await this.api.get<Service[]>('/services')).map((s) => this.row(s))); }
    catch { if (!this.api.denied()) this.loadError.set(true); }
  }
  private row(s: Service): Row { const form = toForm(s); return { s, form, saved: JSON.stringify(form), state: 'idle' }; }

  iconSvg(key: string) { return this.svgs.get(key) ?? this.svgs.get('web'); }
  touch() { this.rows.update((r) => [...r]); }
  val(e: Event) { return (e.target as HTMLInputElement).value; }
  val2(r: Row, f: string, lang: string) { return (r.form as any)[`${f}_${lang}`] as string; }
  len(r: Row, f: string, lang: string) { return this.val2(r, f, lang).length; }
  dirty(r: Row) { return JSON.stringify(r.form) !== r.saved; }
  set(r: Row, key: string, e: Event) { (r.form as any)[key] = (e.target as HTMLInputElement).value; r.state = 'idle'; this.touch(); }
  toggle(r: Row, e: Event) { r.form.active = (e.target as HTMLInputElement).checked; r.state = 'idle'; this.touch(); }
  revert(r: Row) { r.form = JSON.parse(r.saved); r.state = 'idle'; r.error = undefined; this.touch(); }

  async save(r: Row) {
    r.state = 'saving'; this.touch();
    try {
      const s = await this.api.put<Service>(`/services/${r.s.id}`, r.form);
      Object.assign(r, this.row(s), { state: 'ok' }); this.touch();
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
    try { await this.api.put('/services/order', { ids: list.map((r) => r.s.id) }); }
    catch { if (!this.api.denied()) await this.load(); }
    finally { this.busy.set(false); }
  }

  async remove(r: Row) {
    try { await this.api.delete(`/services/${r.s.id}`); this.rows.update((l) => l.filter((x) => x !== r)); }
    catch { if (!this.api.denied()) { r.state = 'error'; r.error = 'No se pudo eliminar'; r.confirmDelete = false; this.touch(); } }
  }

  async create() {
    this.newError.set(''); this.busy.set(true);
    try {
      const s = await this.api.post<Service>('/services', { title: this.newTitle() });
      this.rows.update((l) => [...l, this.row(s)]); this.newTitle.set('');
    } catch (err) { if (!this.api.denied()) this.newError.set(AdminApi.message(err)); }
    finally { this.busy.set(false); }
  }
}
