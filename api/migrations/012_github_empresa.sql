-- =====================================================================================================
-- 012: GitHub de la empresa (ícono junto al de LinkedIn, centrado al pie del Inicio)
--   Cambiar o quitar:  UPDATE site_settings SET github_url = 'https://github.com/…';
--                      UPDATE site_settings SET github_url = NULL;   -- no se muestra
-- =====================================================================================================
ALTER TABLE site_settings
  ADD COLUMN github_url VARCHAR(300) CONSTRAINT github_empresa_url_https CHECK (github_url ~ '^https://[^\s]+$');

UPDATE site_settings SET github_url = 'https://github.com/SoftEnServ';
