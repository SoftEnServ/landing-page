import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

const TOKEN_KEY = 'ses-admin-token';

/**
 * Llamadas del panel de administración a /api/admin/…, con el token de la sesión.
 * Si el servidor responde 401 (sesión vencida o cerrada), `denied` pasa a true y el panel muestra
 * "Acceso Restringido".
 */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private http = inject(HttpClient);
  token = '';
  readonly denied = signal(false);

  private opts() { return { headers: new HttpHeaders({ Authorization: `Bearer ${this.token}` }) }; }

  async startSession(ticket: string | null): Promise<boolean> {
    try {
      if (ticket) {
        const r = await firstValueFrom(this.http.post<{ token: string }>('/api/admin/session', { ticket }));
        this.token = r.token;
        sessionStorage.setItem(TOKEN_KEY, r.token);
      } else {
        this.token = sessionStorage.getItem(TOKEN_KEY) ?? '';
        if (!this.token) throw new Error('sin sesión');
        await this.get('/me');
      }
      return true;
    } catch {
      this.clear();
      return false;
    }
  }

  clear() {
    sessionStorage.removeItem(TOKEN_KEY);
    this.token = '';
    this.denied.set(true);
  }

  private async run<T>(p: Promise<T>): Promise<T> {
    try { return await p; } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 401) this.clear();
      throw err;
    }
  }

  get<T>(path: string) { return this.run(firstValueFrom(this.http.get<T>('/api/admin' + path, this.opts()))); }
  post<T>(path: string, body: unknown) { return this.run(firstValueFrom(this.http.post<T>('/api/admin' + path, body, this.opts()))); }
  put<T>(path: string, body: unknown) { return this.run(firstValueFrom(this.http.put<T>('/api/admin' + path, body, this.opts()))); }
  /** Envía un archivo tal cual (p. ej. una foto), con su tipo como Content-Type */
  putFile<T>(path: string, file: Blob) {
    const headers = new HttpHeaders({ Authorization: `Bearer ${this.token}`, 'Content-Type': file.type });
    return this.run(firstValueFrom(this.http.put<T>('/api/admin' + path, file, { headers })));
  }
  delete<T>(path: string) { return this.run(firstValueFrom(this.http.delete<T>('/api/admin' + path, this.opts()))); }

  /** Mensaje de error para mostrar (el que envía la API en los 400, o uno genérico) */
  static message(err: unknown) {
    if (err instanceof HttpErrorResponse && err.status === 413) return 'El archivo es demasiado grande';
    return err instanceof HttpErrorResponse && err.status === 400 && err.error?.error ? err.error.error : 'No se pudo guardar. Intenta de nuevo.';
  }
}
