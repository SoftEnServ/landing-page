import { Component, computed, inject, signal } from '@angular/core';
import { AdminApi } from '../../core/admin-api.service';

interface Visits {
  totals: { today: number; week: number; month: number; total: number; visitors_month: number; since: string | null };
  byDay: { day: string; visits: number }[];
  byCountry: { country: string; visits: number; visitors: number }[];
  sources: { source: string; visits: number }[];
  latest: { created_at: string; ip: string; country: string | null; region: string | null; city: string | null; path: string;
            referrer: string | null; lang: string | null; user_agent: string | null }[];
  retentionDays: number;
}

/** Panel → Visitas: totales, visitas por día (30 días), por país, de dónde llegan y las últimas 50 (tabla visits). */
@Component({
  selector: 'app-admin-visits',
  styleUrl: './admin-shared.css',
  template: `
    <div class="head">
      <h1><span class="tall">Visitas</span></h1>
      <p class="muted">Visitas al sitio (una por persona cada 30 minutos; los robots no cuentan). Se guardan
        {{ v()?.retentionDays ?? 365 }} días.
        <button type="button" class="link" (click)="load()">Actualizar</button></p>
    </div>

    @if (loadError()) { <p class="notice">No se pudieron cargar las visitas. Recarga la página.</p> }

    @if (v(); as v) {
      <div class="kpis">
        <div class="kpi"><span class="kpi__n">{{ v.totals.today }}</span><span class="kpi__l">Hoy</span></div>
        <div class="kpi"><span class="kpi__n">{{ v.totals.week }}</span><span class="kpi__l">Últimos 7 días</span></div>
        <div class="kpi"><span class="kpi__n">{{ v.totals.month }}</span><span class="kpi__l">Últimos 30 días</span></div>
        <div class="kpi"><span class="kpi__n">{{ v.totals.visitors_month }}</span><span class="kpi__l">Visitantes distintos (30 días)</span></div>
      </div>

      <section class="card">
        <h2>Visitas por día <small>últimos 30 días</small></h2>
        <div class="bars" role="img" [attr.aria-label]="'Visitas por día, máximo ' + maxDay()">
          @for (d of v.byDay; track d.day) {
            <div class="bar" [title]="dayLabel(d.day) + ': ' + d.visits">
              <span class="bar__fill" [style.height.%]="maxDay() ? d.visits / maxDay() * 100 : 0"></span>
            </div>
          }
        </div>
        <div class="bars__axis"><span>{{ dayLabel(v.byDay[0].day) }}</span><span>máx. {{ maxDay() }} por día</span><span>hoy</span></div>
      </section>

      <div class="two">
        <section class="card">
          <h2>Por país <small>30 días</small></h2>
          @if (!v.byCountry.length) { <p class="muted">Sin visitas.</p> }
          @for (c of v.byCountry; track c.country) {
            <div class="row">
              <span class="row__name">{{ flag(c.country) }} {{ countryName(c.country) }}</span>
              <span class="row__bar"><span [style.width.%]="c.visits / v.byCountry[0].visits * 100"></span></span>
              <span class="row__n">{{ c.visits }}</span>
            </div>
          }
        </section>
        <section class="card">
          <h2>De dónde llegan <small>30 días</small></h2>
          @if (!v.sources.length) { <p class="muted">Sin visitas.</p> }
          @for (s of v.sources; track s.source) {
            <div class="row">
              <span class="row__name">{{ s.source }}</span>
              <span class="row__bar"><span [style.width.%]="s.visits / v.sources[0].visits * 100"></span></span>
              <span class="row__n">{{ s.visits }}</span>
            </div>
          }
        </section>
      </div>

      <section class="card">
        <h2>Últimas visitas</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Fecha</th><th>IP</th><th>Ubicación</th><th>Página</th><th>Desde</th><th>Navegador</th></tr></thead>
            <tbody>
              @for (x of v.latest; track $index) {
                <tr>
                  <td>{{ date(x.created_at) }}</td>
                  <td class="mono">{{ x.ip }}</td>
                  <td>{{ flag(x.country) }} {{ place(x) }}</td>
                  <td class="mono">{{ x.path }}</td>
                  <td>{{ host(x.referrer) }}</td>
                  <td class="ua" [title]="x.user_agent ?? ''">{{ browser(x.user_agent) }}</td>
                </tr>
              } @empty { <tr><td colspan="6" class="muted">Sin visitas todavía.</td></tr> }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
  styles: `
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 16px; }
    .kpi { padding: 16px 18px; border-radius: 18px; background: var(--card-bg); box-shadow: var(--card-shadow); display: grid; gap: 2px; }
    .kpi__n { font-size: 1.9rem; font-weight: 800; color: var(--heading); font-variant-numeric: tabular-nums; line-height: 1.1; }
    .kpi__l { font-size: .78rem; color: var(--muted); }
    .card { padding: 16px 20px; margin-bottom: 16px; border-radius: 18px; background: var(--card-bg); box-shadow: var(--card-shadow); }
    .card h2 { margin: 0 0 12px; font-size: 1rem; color: var(--heading); font-variant-caps: small-caps; }
    .card h2 small { font-weight: 500; font-size: .75rem; color: var(--muted); font-variant-caps: normal; margin-left: 6px; }
    .bars { display: grid; grid-template-columns: repeat(30, 1fr); gap: 3px; align-items: end; height: 140px; }
    .bar { height: 100%; display: flex; align-items: flex-end; }
    .bar__fill { width: 100%; min-height: 2px; border-radius: 4px 4px 0 0; background: var(--teal); transition: height .4s; }
    .bar:hover .bar__fill { background: var(--rust); }
    .bars__axis { display: flex; justify-content: space-between; margin-top: 6px; font-size: .72rem; color: var(--muted); }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .row { display: grid; grid-template-columns: 150px 1fr 48px; gap: 10px; align-items: center; padding: 4px 0; font-size: .85rem; }
    .row__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); }
    .row__bar { height: 8px; border-radius: 4px; background: var(--input-bg); box-shadow: var(--input-depth); overflow: hidden; }
    .row__bar span { display: block; height: 100%; border-radius: 4px; background: var(--rust); }
    .row__n { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--heading); }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .8rem; }
    th { text-align: left; font-size: .7rem; text-transform: uppercase; letter-spacing: .05em; color: var(--teal); padding: 6px 8px; border-bottom: 1px solid var(--line); }
    td { padding: 7px 8px; border-bottom: 1px solid var(--line); color: var(--ink); white-space: nowrap; }
    .mono { font-family: ui-monospace, monospace; }
    .ua { max-width: 160px; overflow: hidden; text-overflow: ellipsis; }
    @media (max-width: 860px) { .kpis { grid-template-columns: 1fr 1fr; } .two { grid-template-columns: 1fr; } }
  `,
})
export class AdminVisits {
  private api = inject(AdminApi);
  v = signal<Visits | null>(null);
  loadError = signal(false);
  maxDay = computed(() => Math.max(0, ...(this.v()?.byDay ?? []).map((d) => d.visits)));
  private names = new Intl.DisplayNames(['es'], { type: 'region' });

  constructor() { void this.load(); }

  async load() {
    try { this.v.set(await this.api.get<Visits>('/visits')); this.loadError.set(false); }
    catch { if (!this.api.denied()) this.loadError.set(true); }
  }

  /** Bandera a partir del código de país (CL → 🇨🇱) */
  flag(code: string | null) {
    if (!code || !/^[A-Z]{2}$/.test(code)) return '🌐';
    return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
  }
  countryName(code: string) { try { return /^[A-Z]{2}$/.test(code) ? this.names.of(code) ?? code : 'Desconocido'; } catch { return code; } }
  place(x: Visits['latest'][number]) {
    return [x.city, x.region, x.country ? this.countryName(x.country) : null].filter(Boolean).join(', ') || 'Desconocido';
  }
  host(url: string | null) { try { return url ? new URL(url).host : '(directo)'; } catch { return url ?? ''; } }
  browser(ua: string | null) {
    if (!ua) return '';
    const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Otro';
    const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return os ? `${b} · ${os}` : b;
  }
  dayLabel(d: string) { const [y, m, dd] = d.split('-').map(Number); return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, dd)); }
  date(iso: string) { return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); }
}
