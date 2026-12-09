import { Component, inject } from '@angular/core';
import { SmoothScrollService } from './core/smooth-scroll.service';
import { RouterOutlet } from '@angular/router';
import { Header } from './components/header/header';
import { Footer } from './components/footer/footer';
import { SiteSocial } from './components/site-social/site-social';
import { Splash } from './components/splash/splash';
import { ContactFab } from './components/contact-fab/contact-fab';
import { Demo } from './components/demo/demo';
import { demoSlug, isAdminPage } from './core/subdomain';
import { Admin } from './components/admin/admin';
import { VisitService } from './core/visit.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Splash, Header, Footer, SiteSocial, ContactFab, Demo, Admin],
  template: `
    @if (isAdmin) {
      <!-- Panel de administración (admin.softenserv.cl o, en local, /admin) -->
      <!-- @defer: el panel va en un archivo aparte que solo se descarga aquí (los visitantes de la página no lo cargan) -->
      @defer (on immediate) { <app-admin /> }
    } @else if (isDemo) {
      <!-- Subdominio de un proyecto (p. ej. scheduling-professionals.localhost): su página de demostración -->
      <app-demo />
    } @else {
      <app-splash />
      <app-header />
      <main>
        <router-outlet />
      </main>
      <app-site-social />
      <app-contact-fab />
      <app-footer />
    }
  `,
})
export class App {
  readonly isAdmin = isAdminPage();
  readonly isDemo = !this.isAdmin && !!demoSlug();

  constructor() {
    if (this.isAdmin) return; // el panel no usa el scroll por secciones ni registra visitas
    if (!this.isDemo) inject(SmoothScrollService).init();
    inject(VisitService).record(); // registro de la visita (ver política de privacidad)
  }
}
