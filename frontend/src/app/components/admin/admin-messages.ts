import { Component, inject, signal } from '@angular/core';
import { AdminApi } from '../../core/admin-api.service';

interface Message {
  id: number; created_at: string; email: string; message: string; lang: string | null; status: string;
  notified_to: string | null; consent_at: string | null; privacy_version: string | null; read_at: string | null;
}
interface List { total: number; unread: number; messages: Message[] }

const NOTICE: Record<string, string> = {
  nuevo: 'Aviso por correo no enviado (SMTP sin configurar)', enviado: 'Aviso enviado', error_envio: 'Falló el aviso por correo',
};

/**
 * Panel → Mensajes: lo que llega por el formulario de Contacto (tabla contact_requests), del más nuevo al más
 * antiguo. Marcar como leído / no leído, responder por correo y eliminar (p. ej. si la persona pide borrar sus datos).
 */
@Component({
  selector: 'app-admin-messages',
  styleUrl: './admin-shared.css',
  template: `
    <div class="head">
      <h1><span class="tall">Mensajes</span></h1>
      <p class="muted">Mensajes recibidos por el formulario de Contacto. Se borran solos 24 meses después del último mensaje de
        cada email (política de privacidad).</p>
    </div>

    <div class="tabs" role="tablist">
      <button type="button" role="tab" class="tab" [class.is-on]="filter() === 'unread'" (click)="setFilter('unread')">
        Sin leer <span class="count">{{ data()?.unread ?? 0 }}</span></button>
      <button type="button" role="tab" class="tab" [class.is-on]="filter() === 'all'" (click)="setFilter('all')">
        Todos <span class="count">{{ data()?.total ?? 0 }}</span></button>
    </div>

    @if (loadError()) { <p class="notice">No se pudieron cargar los mensajes. Recarga la página.</p> }
    @if (data() && !data()!.messages.length) {
      <p class="muted empty">{{ filter() === 'unread' ? 'No hay mensajes sin leer.' : 'Aún no llegan mensajes.' }}</p>
    }

    @for (m of data()?.messages ?? []; track m.id) {
      <article class="msg" [class.is-unread]="!m.read_at">
        <div class="msg__head">
          <a class="msg__from" [href]="'mailto:' + m.email + '?subject=' + subject(m)">{{ m.email }}</a>
          <span class="msg__date">{{ date(m.created_at) }}</span>
        </div>
        <p class="msg__text">{{ m.message }}</p>
        <div class="msg__meta">
          <span>{{ m.lang === 'en' ? 'Inglés' : 'Español' }}</span>
          <span [class.is-err]="m.status === 'error_envio'">{{ notice(m.status) }}@if (m.notified_to) { a {{ m.notified_to }} }</span>
          @if (m.consent_at) { <span>Aceptó la política v{{ m.privacy_version }}</span> }
        </div>
        <div class="foot">
          <span class="state">@if (m.read_at) { Leído el {{ date(m.read_at) }} }</span>
          <span class="actions">
            @if (confirm() === m.id) {
              <span class="confirm">¿Eliminar este mensaje?</span>
              <button type="button" class="link" (click)="confirm.set(0)">No</button>
              <button type="button" class="btn btn--danger btn--sm" (click)="remove(m)">Sí, eliminar</button>
            } @else {
              <button type="button" class="link link--danger" (click)="confirm.set(m.id)">Eliminar</button>
              <button type="button" class="link" (click)="read(m, !m.read_at)">{{ m.read_at ? 'Marcar como no leído' : 'Marcar como leído' }}</button>
              <a class="btn btn--primary btn--sm" [href]="'mailto:' + m.email + '?subject=' + subject(m)" (click)="read(m, true)">Responder</a>
            }
          </span>
        </div>
      </article>
    }
  `,
  styles: `
    .tabs { display: flex; gap: 10px; margin-bottom: 18px; }
    .tab { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 12px; border: 1px solid var(--line);
      background: var(--surface); color: var(--heading); font: inherit; font-weight: 600; cursor: pointer; box-shadow: var(--neo-bevel), var(--neo-raise-sm); }
    .tab.is-on { box-shadow: var(--input-depth); color: var(--rust); }
    .count { min-width: 22px; padding: 1px 7px; border-radius: 10px; font-size: .75rem; text-align: center; color: var(--surface); background: var(--teal); }
    .empty { margin-top: 24px; }
    .msg { padding: 16px 20px; margin-bottom: 14px; border-radius: 18px; background: var(--card-bg); box-shadow: var(--card-shadow);
      border-left: 4px solid transparent; }
    .msg.is-unread { border-left-color: var(--rust); }
    .msg__head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }
    .msg__from { font-weight: 700; color: var(--heading); }
    .msg.is-unread .msg__from::before { content: '● '; color: var(--rust); }
    .msg__date { font-size: .8rem; color: var(--muted); }
    .msg__text { margin: 10px 0; white-space: pre-line; line-height: 1.55; color: var(--ink); overflow-wrap: anywhere; }
    .msg__meta { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: .75rem; color: var(--muted); margin-bottom: 8px; }
    .msg__meta .is-err { color: var(--danger); font-weight: 600; }
    a.btn { text-decoration: none; }
  `,
})
export class AdminMessages {
  private api = inject(AdminApi);
  filter = signal<'unread' | 'all'>('unread');
  data = signal<List | null>(null);
  loadError = signal(false);
  confirm = signal(0);

  constructor() { void this.load(); }

  private async load() {
    try { this.data.set(await this.api.get<List>(`/messages?filter=${this.filter()}`)); this.loadError.set(false); }
    catch { if (!this.api.denied()) this.loadError.set(true); }
  }
  setFilter(f: 'unread' | 'all') { this.filter.set(f); void this.load(); }

  notice(s: string) { return NOTICE[s] ?? s; }
  subject(m: Message) { return encodeURIComponent(m.lang === 'en' ? 'Re: your message to SoftEnServ' : 'Re: tu mensaje a SoftEnServ'); }
  date(iso: string) {
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  }

  async read(m: Message, read: boolean) {
    try { await this.api.put(`/messages/${m.id}/read`, { read }); await this.load(); } catch { /* sesión vencida: lo maneja AdminApi */ }
  }
  async remove(m: Message) {
    try { await this.api.delete(`/messages/${m.id}`); this.confirm.set(0); await this.load(); } catch { /* idem */ }
  }
}
