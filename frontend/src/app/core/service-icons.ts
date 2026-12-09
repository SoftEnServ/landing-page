/**
 * Catálogo de íconos de servicio (trazo, 24×24). La base de datos elige uno por su clave (columna
 * services.icon); las claves válidas son las de la restricción de esa columna (migración 005).
 * Para agregar un ícono: agrégalo aquí y su clave en la restricción. Lo usan la landing y el panel.
 */
export const SERVICE_ICONS: { key: string; label: string; paths: string }[] = [
  { key: 'requirements', label: 'Requerimientos (check)', paths: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>' },
  { key: 'web', label: 'Web (pantalla)', paths: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>' },
  { key: 'systems', label: 'Sistemas (módulos)', paths: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>' },
  { key: 'integrations', label: 'Integraciones (enlace)', paths: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>' },
  { key: 'mobile', label: 'Móvil (teléfono)', paths: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>' },
  { key: 'data', label: 'Datos (gráfico)', paths: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
  { key: 'cloud', label: 'Nube', paths: '<path d="M17.5 19a4.5 4.5 0 0 0 .4-8.98A6 6 0 0 0 6.2 9.2 4 4 0 0 0 6.5 19z"/>' },
  { key: 'support', label: 'Soporte (audífonos)', paths: '<path d="M3 14v-2a9 9 0 0 1 18 0v2"/><path d="M21 15a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2zM3 15a2 2 0 0 0 2 2h1v-5H5a2 2 0 0 0-2 2z"/>' },
];
