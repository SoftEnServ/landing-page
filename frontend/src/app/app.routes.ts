import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { NavService } from './core/nav.service';
import { Landing } from './components/landing/landing';
import { Privacy } from './components/privacy/privacy';

/** La landing tiene todas las secciones con scroll (Contacto es la última); privacidad es una página aparte. */
export const routes: Routes = [
  { path: '', component: Landing },
  // Enlaces antiguos a /contact: van a la sección Contacto de la landing
  { path: 'contact', children: [], canActivate: [() => { inject(NavService).openSection('contacto'); return inject(Router).parseUrl('/'); }] },
  // Política de privacidad (enlazada desde el formulario y el footer)
  { path: 'privacy', component: Privacy },
  // Páginas de demostración: las muestra App (ver core/subdomain.ts); aquí solo se evita la redirección
  { path: 'demo/:slug', children: [] },
  // Panel de administración (en local; en producción es admin.softenserv.cl): lo muestra App
  { path: 'admin', children: [] },
  { path: 'admin/**', children: [] },
  { path: '**', redirectTo: '' },
];
