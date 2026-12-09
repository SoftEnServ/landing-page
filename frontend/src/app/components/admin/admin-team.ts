import { Component, inject, signal } from '@angular/core';
import { AdminApi } from '../../core/admin-api.service';
import { NETWORKS as CATALOG, NETWORK_KEYS } from '../../core/social-icons';

/** Integrante tal como lo entrega la API (GET /api/admin/team) */
interface Member {
  id: number; slug: string; name: string; email: string; photo: string; sort_order: number; active: boolean;
  role_es: string | null; role_en: string | null; bio_es: string | null; bio_en: string | null;
  links: { network: string; url: string }[];
}
/** Lo editable de un integrante (borrador en pantalla) */
interface Form {
  name: string; email: string; active: boolean; role_es: string; role_en: string; bio_es: string; bio_en: string;
  links: { network: string; url: string }[];
}
interface Row { m: Member; form: Form; saved: string; state: 'idle' | 'saving' | 'ok' | 'error'; error?: string; confirmDelete?: boolean; photoBusy?: boolean }

/** Redes con ícono en la sección Nosotros (about.ts) */
/** Redes con ícono (catálogo compartido: core/social-icons.ts) */
const NETWORKS = NETWORK_KEYS.map((id) => ({ id, label: CATALOG[id].label }));

const toForm = (m: Member): Form => ({
  name: m.name, email: m.email, active: m.active, role_es: m.role_es ?? '', role_en: m.role_en ?? '',
  bio_es: m.bio_es ?? '', bio_en: m.bio_en ?? '', links: m.links.map((l) => ({ ...l })),
});

/**
 * Panel → Equipo: los integrantes de la sección Nosotros. Nombre, email, cargo y frase (español e inglés),
 * redes sociales, si se muestra o no, y su posición en el carrusel (flechas ↑ ↓, se guarda al instante).
 */
@Component({
  selector: 'app-admin-team',
  template: `
    <div class="head">
      <h1><span class="tall">Equipo</span></h1>
      <p class="muted">Integrantes de la sección Nosotros, en el orden en que aparecen en el carrusel. Los ocultos no se
        muestran en la página.</p>
    </div>

    @if (loadError()) { <p class="notice">No se pudo cargar el equipo. Recarga la página.</p> }

    @for (r of rows(); track r.m.id; let i = $index; let first = $first; let last = $last) {
      <article class="item" [class.is-hidden]="!r.form.active">
        <div class="item__side">
          <span class="pos" title="Posición en el carrusel">{{ i + 1 }}</span>
          <button type="button" class="arrow" [disabled]="first || busy()" (click)="move(i, -1)" aria-label="Subir una posición">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
          </button>
          <button type="button" class="arrow" [disabled]="last || busy()" (click)="move(i, 1)" aria-label="Bajar una posición">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
        </div>

        <div class="item__body">
          <div class="top">
            <!-- Foto: se elige un archivo del computador; se recorta cuadrada al centro y se achica antes de subirla -->
            <div class="photo-box">
              <img class="photo" [class.is-busy]="r.photoBusy" [src]="r.m.photo" alt="" width="72" height="72" />
              <label class="photo-btn" [class.is-disabled]="r.photoBusy" title="Cambiar foto">
                <input type="file" accept="image/jpeg,image/png,image/webp" (change)="upload(r, $event)" [disabled]="r.photoBusy" />
                {{ r.photoBusy ? 'Subiendo…' : 'Cambiar foto' }}
              </label>
              @if (!r.m.photo.includes('sin-foto')) {
                <button type="button" class="link photo-del" (click)="removePhoto(r)" [disabled]="r.photoBusy">Quitar</button>
              }
            </div>
            <label class="f f--grow"><span>Nombre</span>
              <input type="text" maxlength="80" [value]="r.form.name" (input)="set(r, 'name', $event)" /></label>
            <label class="f f--grow"><span>Email</span>
              <input type="email" maxlength="160" [value]="r.form.email" (input)="set(r, 'email', $event)" placeholder="nombre@softenserv.cl" /></label>
            <label class="switch" title="Mostrar en la página">
              <input type="checkbox" [checked]="r.form.active" (change)="toggle(r, $event)" />
              <span class="switch__track" aria-hidden="true"></span>
              <span class="switch__txt">{{ r.form.active ? 'Visible' : 'Oculto' }}</span>
            </label>
          </div>

          <div class="grid2">
            <label class="f"><span>Cargo (español)</span>
              <input type="text" maxlength="80" [value]="r.form.role_es" (input)="set(r, 'role_es', $event)" /></label>
            <label class="f"><span>Cargo (inglés)</span>
              <input type="text" maxlength="80" [value]="r.form.role_en" (input)="set(r, 'role_en', $event)" /></label>
            <label class="f"><span>Frase (español, opcional) <small>{{ r.form.bio_es.length }}/160</small></span>
              <input type="text" maxlength="160" [value]="r.form.bio_es" (input)="set(r, 'bio_es', $event)" /></label>
            <label class="f"><span>Frase (inglés, opcional) <small>{{ r.form.bio_en.length }}/160</small></span>
              <input type="text" maxlength="160" [value]="r.form.bio_en" (input)="set(r, 'bio_en', $event)" /></label>
          </div>

          <div class="links">
            <span class="links__title">Redes sociales</span>
            @for (l of r.form.links; track $index; let k = $index) {
              <div class="link-row">
                <select [value]="l.network" (change)="setLink(r, k, 'network', $event)" aria-label="Red social">
                  @for (n of networks; track n.id) { <option [value]="n.id" [selected]="n.id === l.network">{{ n.label }}</option> }
                </select>
                <input type="url" maxlength="300" [value]="l.url" placeholder="https://…" (input)="setLink(r, k, 'url', $event)" aria-label="Dirección" />
                <button type="button" class="x" (click)="removeLink(r, k)" aria-label="Quitar esta red">✕</button>
              </div>
            }
            <button type="button" class="add" (click)="addLink(r)">+ Agregar red</button>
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
                <span class="confirm">¿Eliminar a {{ r.m.name }}?</span>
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

    <!-- Nuevo integrante: queda al final y oculto hasta completar sus datos -->
    <form class="new" (submit)="$event.preventDefault(); create()">
      <span class="new__title">Agregar integrante</span>
      <input type="text" maxlength="80" placeholder="Nombre" [value]="newName()" (input)="newName.set(val($event))" aria-label="Nombre" />
      <input type="email" maxlength="160" placeholder="nombre@softenserv.cl" [value]="newEmail()" (input)="newEmail.set(val($event))" aria-label="Email" />
      <button type="submit" class="btn btn--primary btn--sm" [disabled]="!newName().trim() || !newEmail().trim() || busy()">Agregar</button>
      @if (newError()) { <span class="state is-err">{{ newError() }}</span> }
    </form>
  `,
  styleUrl: './admin-shared.css',
})
export class AdminTeam {
  private api = inject(AdminApi);
  readonly networks = NETWORKS;

  rows = signal<Row[]>([]);
  loadError = signal(false);
  busy = signal(false);
  newName = signal('');
  newEmail = signal('');
  newError = signal('');

  constructor() { void this.load(); }

  private async load() {
    try {
      const list = await this.api.get<Member[]>('/team');
      this.rows.set(list.map((m) => this.row(m)));
    } catch { if (!this.api.denied()) this.loadError.set(true); }
  }

  private row(m: Member): Row {
    const form = toForm(m);
    return { m, form, saved: JSON.stringify(form), state: 'idle' };
  }

  /** Fuerza a redibujar tras cambiar una fila en el lugar */
  touch() { this.rows.update((r) => [...r]); }
  val(e: Event) { return (e.target as HTMLInputElement).value; }
  dirty(r: Row) { return JSON.stringify(r.form) !== r.saved; }

  set(r: Row, key: keyof Form, e: Event) { (r.form as any)[key] = this.val(e); r.state = 'idle'; this.touch(); }
  toggle(r: Row, e: Event) { r.form.active = (e.target as HTMLInputElement).checked; r.state = 'idle'; this.touch(); }
  setLink(r: Row, k: number, key: 'network' | 'url', e: Event) {
    r.form.links[k][key] = (e.target as HTMLInputElement | HTMLSelectElement).value; r.state = 'idle'; this.touch();
  }
  addLink(r: Row) {
    const used = new Set(r.form.links.map((l) => l.network));
    r.form.links.push({ network: NETWORKS.find((n) => !used.has(n.id))?.id ?? 'web', url: 'https://' });
    this.touch();
  }
  removeLink(r: Row, k: number) { r.form.links.splice(k, 1); r.state = 'idle'; this.touch(); }
  revert(r: Row) { r.form = JSON.parse(r.saved); r.state = 'idle'; r.error = undefined; this.touch(); }

  async save(r: Row) {
    r.state = 'saving'; this.touch();
    try {
      const m = await this.api.put<Member>(`/team/${r.m.id}`, r.form);
      Object.assign(r, this.row(m), { state: 'ok' });
      this.touch();
      setTimeout(() => { if (r.state === 'ok') { r.state = 'idle'; this.touch(); } }, 2500);
    } catch (err) {
      if (this.api.denied()) return;
      r.state = 'error'; r.error = AdminApi.message(err); this.touch();
    }
  }

  /**
   * Sube una foto: se recorta cuadrada al centro y se achica a 480×480 (WebP, o JPG si el navegador no sabe
   * generar WebP) antes de enviarla, así pesa poco (~30–80 KB) sin importar cómo venga la original.
   */
  async upload(r: Row, e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { r.state = 'error'; r.error = 'La foto debe ser JPG, PNG o WebP'; this.touch(); return; }
    if (file.size > 20 * 1024 * 1024) { r.state = 'error'; r.error = 'La foto es demasiado grande (máx. 20 MB)'; this.touch(); return; }
    r.photoBusy = true; r.state = 'idle'; this.touch();
    try {
      const blob = await squareImage(file, 480);
      const { photo } = await this.api.putFile<{ photo: string }>(`/team/${r.m.id}/photo`, blob);
      r.m.photo = photo;
    } catch (err) {
      if (!this.api.denied()) { r.state = 'error'; r.error = err instanceof Error && err.message.startsWith('img:') ? 'No se pudo leer la imagen' : AdminApi.message(err); }
    } finally { r.photoBusy = false; this.touch(); }
  }

  async removePhoto(r: Row) {
    r.photoBusy = true; this.touch();
    try { r.m.photo = (await this.api.delete<{ photo: string }>(`/team/${r.m.id}/photo`)).photo; }
    catch (err) { if (!this.api.denied()) { r.state = 'error'; r.error = 'No se pudo quitar la foto'; } }
    finally { r.photoBusy = false; this.touch(); }
  }

  /** Cambia la posición en el carrusel y la guarda al instante */
  async move(i: number, dir: -1 | 1) {
    const list = [...this.rows()];
    [list[i], list[i + dir]] = [list[i + dir], list[i]];
    this.rows.set(list);
    this.busy.set(true);
    try { await this.api.put('/team/order', { ids: list.map((r) => r.m.id) }); }
    catch { if (!this.api.denied()) await this.load(); }
    finally { this.busy.set(false); }
  }

  async remove(r: Row) {
    try {
      await this.api.delete(`/team/${r.m.id}`);
      this.rows.update((list) => list.filter((x) => x !== r));
    } catch (err) {
      if (this.api.denied()) return;
      r.state = 'error'; r.error = 'No se pudo eliminar'; r.confirmDelete = false; this.touch();
    }
  }

  async create() {
    this.newError.set('');
    this.busy.set(true);
    try {
      const m = await this.api.post<Member>('/team', { name: this.newName(), email: this.newEmail() });
      this.rows.update((list) => [...list, this.row(m)]);
      this.newName.set(''); this.newEmail.set('');
    } catch (err) {
      if (!this.api.denied()) this.newError.set(AdminApi.message(err));
    } finally { this.busy.set(false); }
  }
}

/** Recorta la imagen cuadrada (al centro) y la deja de `size`×`size` px */
async function squareImage(file: File, size: number): Promise<Blob> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('img: no se pudo leer'); }
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(size, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = out;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  const encode = (type: string, q: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, q));
  const webp = await encode('image/webp', 0.86);
  if (webp && webp.type === 'image/webp') return webp;
  const jpg = await encode('image/jpeg', 0.88);
  if (!jpg) throw new Error('img: no se pudo convertir');
  return jpg;
}
