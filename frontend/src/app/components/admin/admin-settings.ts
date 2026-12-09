import { Component, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AdminApi } from '../../core/admin-api.service';
import { NETWORKS, NETWORK_KEYS } from '../../core/social-icons';

interface Link { network: string; url: string; visible: boolean }
interface Settings { contact_email: string; links: Link[]; updated_at?: string }

/**
 * Panel → Empresa: el email de contacto (se muestra en Contacto y recibe los mensajes del formulario) y las redes
 * sociales de la empresa: las que se quieran, cada una con su dirección, visible u oculta y en orden. Las visibles
 * aparecen como íconos al pie del Inicio, en ese orden.
 */
@Component({
  selector: 'app-admin-settings',
  styleUrl: './admin-shared.css',
  template: `
    <div class="head">
      <h1><span class="tall">Empresa</span></h1>
      <p class="muted">Email de contacto y redes sociales de SoftEnServ. Las redes visibles aparecen como íconos al pie del
        Inicio, en el orden de esta lista.</p>
    </div>

    @if (loadError()) { <p class="notice">No se pudieron cargar los datos. Recarga la página.</p> }

    @if (form(); as f) {
      <article class="item item--single">
        <div class="item__body">
          <label class="f"><span>Email de contacto</span>
            <input type="email" maxlength="160" [value]="f.contact_email" (input)="setEmail($event)" placeholder="contact@softenserv.cl" />
          </label>
          <p class="hint">Se muestra en la sección Contacto y es donde llegan los avisos del formulario.</p>

          <div class="links">
            <span class="links__title">Redes sociales</span>
            @if (!f.links.length) { <p class="hint">Sin redes: no se muestra ningún ícono en el Inicio.</p> }
            @for (l of f.links; track $index; let k = $index; let first = $first; let last = $last) {
              <div class="net-row" [class.is-off]="!l.visible">
                <span class="net-order">
                  <button type="button" class="arrow" [disabled]="first" (click)="move(k, -1)" aria-label="Subir">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
                  </button>
                  <button type="button" class="arrow" [disabled]="last" (click)="move(k, 1)" aria-label="Bajar">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                </span>
                <span class="net-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                       stroke-linejoin="round" [innerHTML]="icon(l.network)"></svg>
                </span>
                <select [value]="l.network" (change)="setLink(k, 'network', $event)" aria-label="Red social">
                  @for (n of keys; track n) { <option [value]="n" [selected]="n === l.network">{{ label(n) }}</option> }
                </select>
                <input type="url" maxlength="300" [value]="l.url" placeholder="https://…" (input)="setLink(k, 'url', $event)" aria-label="Dirección" />
                <label class="switch" title="Mostrar en el Inicio">
                  <input type="checkbox" [checked]="l.visible" (change)="setVisible(k, $event)" />
                  <span class="switch__track" aria-hidden="true"></span>
                  <span class="switch__txt">{{ l.visible ? 'Visible' : 'Oculta' }}</span>
                </label>
                <button type="button" class="x" (click)="remove(k)" aria-label="Quitar esta red">✕</button>
              </div>
            }
            @if (f.links.length < keys.length) {
              <button type="button" class="add" (click)="add()">+ Agregar red</button>
            }
          </div>

          <div class="foot">
            <span class="state" [class.is-err]="state() === 'error'">
              @switch (state()) {
                @case ('saving') { Guardando… }
                @case ('ok') { ✓ Guardado }
                @case ('error') { {{ error() }} }
                @default { @if (dirty()) { Sin guardar } }
              }
            </span>
            <span class="actions">
              @if (dirty()) { <button type="button" class="link" (click)="revert()">Deshacer</button> }
              <button type="button" class="btn btn--primary btn--sm" [disabled]="!dirty() || state() === 'saving'" (click)="save()">Guardar</button>
            </span>
          </div>
        </div>
      </article>
    }
  `,
  styles: `
    .item--single { grid-template-columns: 1fr; }
    .hint { margin: -4px 0 4px; font-size: .78rem; color: var(--muted); }
    .links__title { font-size: .72rem; font-weight: 700; color: var(--teal); text-transform: uppercase; letter-spacing: .05em; }
    .net-row { display: grid; grid-template-columns: auto auto 160px 1fr auto auto; gap: 10px; align-items: center; }
    .net-row.is-off .net-icon, .net-row.is-off select, .net-row.is-off input[type='url'] { opacity: .5; }
    .net-order { display: flex; gap: 4px; }
    .net-order .arrow { width: 26px; height: 26px; }
    .net-icon { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; color: var(--heading);
      background: var(--surface); border: 1px solid var(--line); box-shadow: var(--neo-bevel), var(--neo-raise-sm); }
    .net-row .switch { padding-bottom: 0; }
    @media (max-width: 860px) {
      .net-row { grid-template-columns: auto auto 1fr auto; }
      .net-row input[type='url'] { grid-column: 1 / -1; grid-row: 2; }
      .net-row .switch { grid-column: 1 / 3; grid-row: 3; }
      .net-row .x { grid-row: 1; grid-column: 4; }
    }
  `,
})
export class AdminSettings {
  private api = inject(AdminApi);
  private sanitizer = inject(DomSanitizer);
  readonly keys = NETWORK_KEYS;
  form = signal<Settings | null>(null);
  private saved = '';
  state = signal<'idle' | 'saving' | 'ok' | 'error'>('idle');
  error = signal('');
  loadError = signal(false);
  private icons = new Map<string, SafeHtml>();

  constructor() { void this.load(); }

  label(key: string) { return (NETWORKS[key] ?? NETWORKS['web']).label; }
  icon(key: string): SafeHtml {
    let v = this.icons.get(key);
    if (!v) { v = this.sanitizer.bypassSecurityTrustHtml((NETWORKS[key] ?? NETWORKS['web']).svg); this.icons.set(key, v); }
    return v;
  }

  private async load() {
    try { this.apply(await this.api.get<Settings>('/settings')); }
    catch { if (!this.api.denied()) this.loadError.set(true); }
  }
  private apply(s: Settings) {
    const f: Settings = { contact_email: s.contact_email ?? '', links: (s.links ?? []).map((l) => ({ network: l.network, url: l.url, visible: l.visible })) };
    this.saved = JSON.stringify(f); this.form.set(f);
  }
  dirty() { return JSON.stringify(this.form()) !== this.saved; }

  /** Cambia el formulario (copia nueva para que se vuelva a dibujar) */
  private change(fn: (f: Settings) => void) {
    const f = structuredClone(this.form()!);
    fn(f);
    this.form.set(f);
    this.state.set('idle');
  }
  setEmail(e: Event) { this.change((f) => (f.contact_email = (e.target as HTMLInputElement).value)); }
  setLink(k: number, key: 'network' | 'url', e: Event) { this.change((f) => (f.links[k][key] = (e.target as HTMLInputElement).value)); }
  setVisible(k: number, e: Event) { this.change((f) => (f.links[k].visible = (e.target as HTMLInputElement).checked)); }
  move(k: number, dir: -1 | 1) { this.change((f) => ([f.links[k], f.links[k + dir]] = [f.links[k + dir], f.links[k]])); }
  remove(k: number) { this.change((f) => f.links.splice(k, 1)); }
  add() {
    this.change((f) => {
      const used = new Set(f.links.map((l) => l.network));
      f.links.push({ network: this.keys.find((n) => !used.has(n)) ?? 'web', url: 'https://', visible: true });
    });
  }
  revert() { this.form.set(JSON.parse(this.saved)); this.state.set('idle'); }

  async save() {
    this.state.set('saving');
    try {
      this.apply(await this.api.put<Settings>('/settings', this.form()));
      this.state.set('ok');
      setTimeout(() => { if (this.state() === 'ok') this.state.set('idle'); }, 2500);
    } catch (err) {
      if (this.api.denied()) return;
      this.error.set(AdminApi.message(err)); this.state.set('error');
    }
  }
}
