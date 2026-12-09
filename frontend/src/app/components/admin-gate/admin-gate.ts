import { Component, ElementRef, inject, signal, viewChild, viewChildren } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { I18nService } from '../../core/i18n.service';
import { adminUrl } from '../../core/subdomain';

type Status = 'idle' | 'checking' | 'invalid' | 'blocked' | 'not_configured' | 'error' | 'opening' | 'popup_blocked';

/**
 * Acceso al panel de administración: un botón circular en el footer abre una ventana pequeña con 6 casillas.
 * Al completar el código, la API lo valida (POST /api/admin/login) y entrega un pase de un solo uso con el que
 * se abre el panel en una pestaña nueva. La sesión del panel la valida siempre el servidor.
 */
@Component({
  selector: 'app-admin-gate',
  template: `
    <button type="button" class="gate-btn" (click)="open()" [attr.aria-label]="t().open" [attr.title]="t().open">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
           stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
    </button>

    <dialog #dlg class="gate" [class.is-closing]="closing()" (click)="onBackdrop($event)" (cancel)="$event.preventDefault(); close()"
            aria-labelledby="gate-title">
      <button type="button" class="gate__close" (click)="close()" [attr.aria-label]="t().close">✕</button>
      <div class="gate__in">
        <span class="gate__icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
               stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
        </span>
        <!-- Sin textos a la vista: el estado se ve en las casillas (los lectores de pantalla sí lo anuncian) -->
        <h2 id="gate-title" class="sr-only">{{ t().title }}</h2>
        <div class="code" [class.is-bad]="isError()" [class.is-checking]="status() === 'checking'"
             [class.is-ok]="status() === 'opening' || status() === 'popup_blocked'" (paste)="onPaste($event)">
          @for (d of digits(); track $index) {
            <input #box class="code__box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1"
                   [attr.autocomplete]="$index === 0 ? 'one-time-code' : 'off'" [attr.aria-label]="t().digit + ' ' + ($index + 1)"
                   [value]="d" [disabled]="busy()" (input)="onInput($index, $event)" (keydown)="onKey($index, $event)" (focus)="select($event)" />
          }
        </div>

        <p class="sr-only" role="status" aria-live="polite">
          @switch (status()) {
            @case ('checking') { {{ t().checking }} }
            @case ('invalid') { {{ t().invalid }} }
            @case ('blocked') { {{ t().blocked }} }
            @case ('not_configured') { {{ t().notConfigured }} }
            @case ('error') { {{ t().error }} }
            @case ('opening') { {{ t().opening }} }
            @case ('popup_blocked') { {{ t().blockedPopup }} }
          }
        </p>
        @if (status() === 'popup_blocked') {
          <!-- el navegador bloqueó la pestaña nueva: un clic aquí la abre (solo ícono) -->
          <button type="button" class="btn btn--primary gate__open" (click)="openPanel()" [attr.aria-label]="t().openBtn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
                 stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>
          </button>
        }
      </div>
    </dialog>
  `,
  styles: `
    /* Botón circular del footer: hundido en la barra oscura, con el candado */
    .gate-btn { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; padding: 0; cursor: pointer;
      color: rgba(255, 255, 255, .82); background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .22);
      box-shadow: inset 0 2px 4px rgba(0, 0, 0, .45), 0 1px 0 rgba(255, 255, 255, .1);
      transition: color .2s, background-color .2s, box-shadow .2s, transform .2s; }
    .gate-btn:hover { color: #fff; background: rgba(255, 255, 255, .14); box-shadow: inset 0 2px 4px rgba(0, 0, 0, .35), 0 0 10px rgba(255, 255, 255, .18); }
    .gate-btn:active { transform: scale(.92); }
    @media (max-width: 520px) { .gate-btn { width: 26px; height: 26px; } }
    .gate-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

    /* Ventana: ~1/6 de la pantalla en escritorio (≈41% de ancho × 41% de alto) y ~1/4 en celular */
    .gate { box-sizing: border-box; width: clamp(360px, 41vw, 560px); height: clamp(300px, 41vh, 440px); padding: 0;
      border: 1px solid var(--line); border-radius: 30px; background: var(--surface); color: var(--ink); overflow: hidden;
      white-space: normal; font-size: 1rem; line-height: 1.5; /* no hereda el estilo del texto del footer */
      box-shadow: var(--neo-bevel), var(--neo-raise), 0 40px 90px -20px rgba(10, 18, 32, .55); }
    @media (max-width: 720px) {
      .gate { width: 92vw; height: max(250px, 28vh); border-radius: 24px; }
      .gate__in { gap: 6px; padding: 16px 14px; }
      .gate__icon { width: 38px; height: 38px; border-radius: 12px; }
      .gate__icon svg { width: 18px; height: 18px; }
    }
    .gate[open] { animation: gate-in 320ms cubic-bezier(.2, .8, .2, 1); }
    @keyframes gate-in { from { opacity: 0; transform: scale(.94) translateY(10px); } }
    .gate::backdrop { background: rgba(14, 22, 36, .55); backdrop-filter: blur(4px); animation: fade 260ms ease; }
    .gate.is-closing { animation: gate-out 260ms ease forwards; }
    .gate.is-closing::backdrop { animation: fade 260ms ease reverse forwards; }
    @keyframes gate-out { to { opacity: 0; filter: blur(10px); transform: scale(1.03); } }
    @keyframes fade { from { opacity: 0; } }

    .gate__close { position: absolute; top: 14px; right: 14px; width: 34px; height: 34px; border-radius: 8px; border: 1px solid var(--line);
      background: var(--surface); color: var(--heading); cursor: pointer; display: grid; place-items: center;
      box-shadow: var(--neo-bevel), var(--neo-raise-sm); transition: transform 200ms, box-shadow 200ms; }
    .gate__close:hover { transform: rotate(90deg); }
    .gate__close:active { box-shadow: var(--neo-press); }

    .gate__in { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px;
      padding: 22px clamp(16px, 4vw, 36px); text-align: center; }
    .gate__icon { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; color: var(--surface);
      background: var(--rust); box-shadow: var(--neo-bevel-color), var(--neo-raise-sm); }

    /* 6 casillas hundidas, como los campos del formulario */
    .code { display: flex; gap: clamp(6px, 1.4vw, 10px); margin-top: 6px; }
    .code__box { box-sizing: border-box; width: clamp(38px, 5vw, 48px); height: clamp(46px, 6vw, 56px); padding: 0; text-align: center;
      font: 700 1.4rem/1 var(--font, inherit); color: var(--heading); caret-color: var(--rust);
      background: var(--input-bg); border: 1px solid var(--input-line); border-radius: 12px; box-shadow: var(--input-depth);
      transition: box-shadow .2s, border-color .2s; }
    .code__box:focus { outline: none; box-shadow: var(--input-depth-focus); }
    .code__box:disabled { opacity: .6; }
    .code.is-bad .code__box { box-shadow: var(--input-depth-error); animation: shake 380ms ease; }
    @keyframes shake { 20%, 60% { translate: -6px 0; } 40%, 80% { translate: 6px 0; } }

    /* Estados sin texto: validando (las casillas laten), correcto (verde) */
    .code.is-checking .code__box { animation: pulse 700ms ease-in-out infinite alternate; }
    .code.is-checking .code__box:nth-child(2n) { animation-delay: 120ms; }
    @keyframes pulse { to { opacity: .55; } }
    .code.is-ok .code__box { border-color: var(--teal); box-shadow: var(--input-depth-focus); color: var(--teal); }
    .gate__open { margin-top: 8px; width: 44px; height: 44px; padding: 0; border-radius: 50%; display: grid; place-items: center; }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  `,
})
export class AdminGate {
  private http = inject(HttpClient);
  private i18n = inject(I18nService);
  t = () => this.i18n.t().admin;

  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private boxes = viewChildren<ElementRef<HTMLInputElement>>('box');

  digits = signal<string[]>(['', '', '', '', '', '']);
  status = signal<Status>('idle');
  closing = signal(false);
  busy = () => this.status() === 'checking' || this.status() === 'opening';
  isError = () => ['invalid', 'blocked', 'not_configured', 'error'].includes(this.status());
  private ticket = '';

  open() {
    this.digits.set(['', '', '', '', '', '']);
    this.status.set('idle');
    this.closing.set(false);
    this.dlg().nativeElement.showModal();
    setTimeout(() => this.focus(0), 60);
  }

  close() {
    if (this.closing()) return;
    this.closing.set(true);
    setTimeout(() => { this.dlg().nativeElement.close(); this.closing.set(false); }, 260);
  }

  onBackdrop(e: MouseEvent) { if (e.target === this.dlg().nativeElement) this.close(); }

  private focus(i: number) { this.boxes()[Math.max(0, Math.min(5, i))]?.nativeElement.focus(); }
  select(e: FocusEvent) { (e.target as HTMLInputElement).select(); }

  private setDigit(i: number, v: string) {
    const d = [...this.digits()]; d[i] = v; this.digits.set(d);
  }

  onInput(i: number, e: Event) {
    const el = e.target as HTMLInputElement;
    const only = el.value.replace(/\D/g, '');
    if (only.length > 1) { this.fill(only, i); return; }     // autocompletado del teclado: varios dígitos de una vez
    el.value = only;
    this.setDigit(i, only);
    if (this.isError()) this.status.set('idle');
    if (only) { if (i < 5) this.focus(i + 1); else this.submit(); }
  }

  onKey(i: number, e: KeyboardEvent) {
    if (e.key === 'Backspace' && !this.digits()[i] && i > 0) { e.preventDefault(); this.setDigit(i - 1, ''); this.focus(i - 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); this.focus(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); this.focus(i + 1); }
    else if (e.key === 'Enter') this.submit();
  }

  onPaste(e: ClipboardEvent) {
    const text = e.clipboardData?.getData('text') ?? '';
    if (!/\d/.test(text)) return;
    e.preventDefault();
    this.fill(text.replace(/\D/g, ''), 0);
  }

  /** Reparte varios dígitos desde la casilla `from` */
  private fill(nums: string, from: number) {
    const d = [...this.digits()];
    for (let k = 0; k < nums.length && from + k < 6; k++) d[from + k] = nums[k];
    this.digits.set(d);
    this.boxes().forEach((b, k) => (b.nativeElement.value = d[k]));
    const next = d.findIndex((x) => !x);
    if (next === -1) this.submit(); else this.focus(next);
  }

  async submit() {
    const code = this.digits().join('');
    if (!/^\d{6}$/.test(code) || this.busy()) return;
    this.status.set('checking');
    try {
      const r = await firstValueFrom(this.http.post<{ ticket: string }>('/api/admin/login', { code }));
      this.ticket = r.ticket;
      this.status.set('opening');
      // El pase va en el fragmento (#): no queda en registros de servidores ni en el historial del servidor
      if (this.openPanel()) setTimeout(() => this.close(), 900);
    } catch (err) {
      const s = err instanceof HttpErrorResponse ? err.status : 0;
      this.status.set(s === 401 ? 'invalid' : s === 429 ? 'blocked' : s === 503 ? 'not_configured' : 'error');
      this.digits.set(['', '', '', '', '', '']);
      setTimeout(() => this.focus(0), 30);
    }
  }

  /** Abre el panel en una pestaña nueva. Si el navegador la bloquea, se ofrece un botón (un clic sí la abre). */
  openPanel(): boolean {
    const w = window.open(`${adminUrl()}#ticket=${encodeURIComponent(this.ticket)}`, '_blank');
    if (!w) { this.status.set('popup_blocked'); return false; }
    try { w.opener = null; } catch { /* otra ventana */ }
    if (this.status() === 'popup_blocked') setTimeout(() => this.close(), 300);
    return true;
  }
}
