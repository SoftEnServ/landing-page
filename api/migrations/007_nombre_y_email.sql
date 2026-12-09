-- =====================================================================================================
-- 007: nombre de la empresa y email de contacto
--   Razón social: Software Engineering Services · nombre de fantasía: SoftEnServ · RUT 78.290.112-5
--   Email de la empresa: contact@softenserv.cl
-- =====================================================================================================

-- Email (solo si sigue uno de los anteriores: si ya se cambió a mano, se respeta)
UPDATE site_settings SET contact_email = 'contact@softenserv.cl'
 WHERE contact_email IN ('contacto@softenserv.cl', 'softenserv@gmail.com');

-- Política de privacidad: nombre de la empresa (y nueva versión, porque cambia el texto)
UPDATE privacy_sections
   SET body = replace(replace(body,
         'Software Engineering Services ("SES"), [RAZÓN SOCIAL], RUT [XX.XXX.XXX-X],', 'Software Engineering Services (nombre de fantasía SoftEnServ), RUT 78.290.112-5,'),
         'personas de SES', 'personas de SoftEnServ')
 WHERE lang = 'es';
UPDATE privacy_sections
   SET body = replace(replace(body,
         'Software Engineering Services ("SES"), [LEGAL NAME], tax ID (RUT) [XX.XXX.XXX-X],', 'Software Engineering Services (trading as SoftEnServ), tax ID (RUT) 78.290.112-5,'),
         'the SES people', 'the SoftEnServ people')
 WHERE lang = 'en';
UPDATE site_settings SET privacy_version = '1.1', privacy_updated_on = CURRENT_DATE WHERE privacy_version = '1.0';

-- Casilla de consentimiento del formulario
UPDATE content_texts SET value = replace(value, 'que SES use', 'que SoftEnServ use')
 WHERE section = 'contact' AND field = 'consent' AND lang = 'es';
UPDATE content_texts SET value = replace(value, 'that SES may', 'that SoftEnServ may')
 WHERE section = 'contact' AND field = 'consent' AND lang = 'en';
