-- =====================================================================================================
-- 011: redes sociales de la empresa (se muestran centradas al pie del Inicio)
--   Cambiar o quitar:  UPDATE site_settings SET linkedin_url = 'https://www.linkedin.com/in/…';
--                      UPDATE site_settings SET linkedin_url = NULL;   -- no se muestra
-- =====================================================================================================
ALTER TABLE site_settings
  ADD COLUMN linkedin_url VARCHAR(300) CONSTRAINT linkedin_empresa_url_https CHECK (linkedin_url ~ '^https://[^\s]+$');

UPDATE site_settings SET linkedin_url = 'https://www.linkedin.com/in/software-engineering-services-spa-b064b7454/';
