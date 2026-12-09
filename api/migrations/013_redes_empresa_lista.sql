-- =====================================================================================================
-- 013: redes sociales de la empresa como lista (las que se quieran, cada una visible u oculta y en orden)
--   company_links   red, dirección (https://…), visible y orden. Las visibles aparecen como íconos al pie del Inicio.
--   Reemplaza a site_settings.linkedin_url y github_url (sus valores pasan a esta tabla).
--   Ver:      SELECT network, url, visible, sort_order FROM company_links ORDER BY sort_order;
--   Ocultar:  UPDATE company_links SET visible = FALSE WHERE network = 'github';
-- =====================================================================================================
CREATE TABLE company_links (
  id         SERIAL PRIMARY KEY,
  -- el ícono de cada red está en el código (frontend/src/app/core/social-icons.ts)
  network    VARCHAR(20)  NOT NULL UNIQUE
    CONSTRAINT red_empresa_conocida CHECK (network IN ('linkedin', 'github', 'gitlab', 'x', 'instagram', 'facebook', 'youtube',
                                                       'tiktok', 'whatsapp', 'behance', 'dribbble', 'web')),
  url        VARCHAR(300) NOT NULL CONSTRAINT red_empresa_url_https CHECK (url ~ '^https://[^\s]+$'),
  visible    BOOLEAN      NOT NULL DEFAULT TRUE,
  sort_order SMALLINT     NOT NULL DEFAULT 0
);

INSERT INTO company_links (network, url, sort_order)
SELECT 'linkedin', linkedin_url, 1 FROM site_settings WHERE linkedin_url IS NOT NULL
UNION ALL
SELECT 'github', github_url, 2 FROM site_settings WHERE github_url IS NOT NULL;

ALTER TABLE site_settings DROP COLUMN linkedin_url, DROP COLUMN github_url;

-- El equipo usa el mismo catálogo de redes (se suman TikTok y WhatsApp)
ALTER TABLE team_member_links DROP CONSTRAINT red_social_conocida;
ALTER TABLE team_member_links ADD CONSTRAINT red_social_conocida
  CHECK (network IN ('linkedin', 'github', 'gitlab', 'x', 'instagram', 'facebook', 'youtube', 'tiktok', 'whatsapp', 'behance', 'dribbble', 'web'));
