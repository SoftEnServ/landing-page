import { Component, computed, inject, signal } from '@angular/core';
import { AdminApi } from '../../core/admin-api.service';

interface Text { heading: string; body: string }
interface Section { es: Text; en: Text }
interface Policy { version: string; updated_on: string; sections: Section[] }

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/**
 * Panel → Privacidad: el contenido de la política (página /privacy). Secciones con título y texto en español e
 * inglés, que se pueden agregar, quitar y reordenar; versión y fecha. Se guarda todo junto.
 * En los textos, {email} se reemplaza por el email de contacto.
 */
@Component({
  selector: 'app-admin-privacy',
  styleUrl: './admin-shared.css',
  template: `
    <div class="head">
      <h1><span class="tall">Privacidad</span></h1>
      <p class="muted">Contenido de la política de privacidad (página /privacy). En los textos, <code>{{ '{' }}email{{ '}' }}</code> se
        reemplaza por el email de contacto. Los saltos de línea se respetan. El título y la introducción de la página están en Textos → Privacidad.</p>
    </div>

    @if (loadError()) { <p class="notice">No se pudo cargar la política. Recarga la página.</p> }

    @if (form(); as f) {
      @if (pending().length) {
        <p class="warn">Hay datos por completar (entre corchetes) en: {{ pending().join(', ') }}.</p>
      }

      <article class="item item--single meta">
        <div class="grid2">
          <label class="f"><span>Versión</span>
            <input type="text" maxlength="20" [value]="f.version" (input)="setMeta('version', $event)" /></label>
          <label class="f"><span>Fecha de actualización</span>
            <input type="date" [value]="f.updated_on" (input)="setMeta('updated_on', $event)" /></label>
        </div>
        @if (contentChanged() && f.version === savedVersion()) {
          <p class="hint">Cambiaste el contenido: sube la versión (p. ej. {{ nextVersion() }}) y la fecha. Los mensajes del formulario
            guardan qué versión aceptó cada persona.
            <button type="button" class="link" (click)="bump()">Subir a {{ nextVersion() }} con fecha de hoy</button></p>
        }
      </article>

      @for (sec of f.sections; track $index; let i = $index; let first = $first; let last = $last) {
        <article class="item">
          <div class="item__side">
            <span class="pos">{{ i + 1 }}</span>
            <button type="button" class="arrow" [disabled]="first" (click)="move(i, -1)" aria-label="Subir">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
            </button>
            <button type="button" class="arrow" [disabled]="last" (click)="move(i, 1)" aria-label="Bajar">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </button>
          </div>
          <div class="item__body">
            <div class="grid2">
              @for (l of langs; track l.code) {
                <div class="lang">
                  <label class="f"><span>Título ({{ l.name }}) <small [class.over]="text(sec, l.code).heading.length > 120">{{ text(sec, l.code).heading.length }}/120</small></span>
                    <input type="text" [value]="text(sec, l.code).heading" (input)="setText(i, l.code, 'heading', $event)" /></label>
                  <label class="f"><span>Texto ({{ l.name }}) <small [class.over]="text(sec, l.code).body.length > 3000">{{ text(sec, l.code).body.length }}/3000</small></span>
                    <textarea rows="7" [value]="text(sec, l.code).body" (input)="setText(i, l.code, 'body', $event)"></textarea></label>
                </div>
              }
            </div>
            <div class="foot">
              <span></span>
              <span class="actions">
                @if (confirm() === i) {
                  <span class="confirm">¿Quitar esta sección?</span>
                  <button type="button" class="link" (click)="confirm.set(-1)">No</button>
                  <button type="button" class="btn btn--danger btn--sm" (click)="remove(i)">Sí, quitar</button>
                } @else {
                  <button type="button" class="link link--danger" (click)="confirm.set(i)">Quitar sección</button>
                }
              </span>
            </div>
          </div>
        </article>
      }
      <button type="button" class="add" (click)="add()">+ Agregar sección</button>

      <div class="savebar">
        <span class="state" [class.is-err]="state() === 'error'">
          @switch (state()) {
            @case ('saving') { Guardando… }
            @case ('ok') { ✓ Guardado: la página ya muestra la política nueva }
            @case ('error') { {{ error() }} }
            @default { @if (dirty()) { Cambios sin guardar } }
          }
        </span>
        <span class="actions">
          @if (dirty()) { <button type="button" class="link" (click)="revert()">Deshacer todo</button> }
          <button type="button" class="btn btn--primary btn--sm" [disabled]="!dirty() || state() === 'saving'" (click)="save()">Guardar política</button>
        </span>
      </div>
    }
  `,
  styles: `
    .item--single { grid-template-columns: 1fr; }
    .meta .grid2 { max-width: 520px; }
    input[type='date'] { box-sizing: border-box; width: 100%; padding: 8px 12px; border-radius: 12px; font: inherit; color: var(--ink);
      background: var(--input-bg); border: 1px solid var(--input-line); box-shadow: var(--input-depth); }
    .lang { display: grid; gap: 10px; align-content: start; }
    .hint { margin: 10px 0 0; font-size: .8rem; color: var(--muted); }
    .warn { margin: 0 0 16px; padding: 12px 16px; border-radius: 14px; font-size: .85rem; font-weight: 600; color: #9a5b00;
      background: color-mix(in srgb, #f2a93b 16%, transparent); border: 1px solid color-mix(in srgb, #f2a93b 45%, transparent); }
    code { font-size: .85em; }
    .savebar { position: sticky; bottom: 0; z-index: 3; display: flex; justify-content: space-between; align-items: center; gap: 12px;
      margin-top: 16px; padding: 12px 18px; border-radius: 16px; background: var(--surface); box-shadow: var(--neo-bevel), var(--neo-raise); }
  `,
})
export class AdminPrivacy {
  private api = inject(AdminApi);
  readonly langs = [{ code: 'es', name: 'español' }, { code: 'en', name: 'inglés' }] as const;

  form = signal<Policy | null>(null);
  private saved = signal('');
  savedVersion = signal('');
  state = signal<'idle' | 'saving' | 'ok' | 'error'>('idle');
  error = signal('');
  loadError = signal(false);
  confirm = signal(-1);

  constructor() { void this.load(); }

  private async load() {
    try { this.apply(await this.api.get<Policy>('/privacy')); }
    catch { if (!this.api.denied()) this.loadError.set(true); }
  }
  private apply(p: Policy) {
    const f: Policy = { version: p.version ?? '', updated_on: p.updated_on ?? today(), sections: p.sections ?? [] };
    this.saved.set(JSON.stringify(f)); this.savedVersion.set(f.version); this.form.set(f);
  }

  text(sec: Section, lang: string): Text { return (sec as any)[lang] as Text; }
  dirty() { return JSON.stringify(this.form()) !== this.saved(); }
  /** ¿Cambió el contenido (no solo la versión o la fecha)? */
  contentChanged = computed(() => {
    const f = this.form(); if (!f || !this.saved()) return false;
    return JSON.stringify(f.sections) !== JSON.stringify(JSON.parse(this.saved()).sections);
  });
  nextVersion() {
    const v = this.savedVersion(); const m = /^(\d+)\.(\d+)$/.exec(v);
    return m ? `${m[1]}.${Number(m[2]) + 1}` : `${v}.1`;
  }
  /** Secciones con datos pendientes entre corchetes, p. ej. [DIRECCIÓN] */
  pending = computed(() => (this.form()?.sections ?? [])
    .map((s, i) => (/\[[^\]]+\]/.test(s.es.body + s.en.body + s.es.heading + s.en.heading) ? `sección ${i + 1}` : ''))
    .filter(Boolean));

  private change(fn: (f: Policy) => void) {
    const f = structuredClone(this.form()!); fn(f); this.form.set(f); this.state.set('idle');
  }
  setMeta(key: 'version' | 'updated_on', e: Event) { this.change((f) => (f[key] = (e.target as HTMLInputElement).value)); }
  setText(i: number, lang: string, key: keyof Text, e: Event) {
    this.change((f) => ((f.sections[i] as any)[lang][key] = (e.target as HTMLInputElement).value));
  }
  move(i: number, dir: -1 | 1) { this.change((f) => ([f.sections[i], f.sections[i + dir]] = [f.sections[i + dir], f.sections[i]])); }
  add() { this.change((f) => f.sections.push({ es: { heading: '', body: '' }, en: { heading: '', body: '' } })); }
  remove(i: number) { this.change((f) => f.sections.splice(i, 1)); this.confirm.set(-1); }
  bump() { this.change((f) => { f.version = this.nextVersion(); f.updated_on = today(); }); }
  revert() { this.form.set(JSON.parse(this.saved())); this.state.set('idle'); }

  async save() {
    this.state.set('saving');
    try {
      this.apply(await this.api.put<Policy>('/privacy', this.form()));
      this.state.set('ok');
      setTimeout(() => { if (this.state() === 'ok') this.state.set('idle'); }, 3500);
    } catch (err) {
      if (this.api.denied()) return;
      this.error.set(AdminApi.message(err)); this.state.set('error');
    }
  }
}
