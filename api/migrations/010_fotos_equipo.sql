-- =====================================================================================================
-- 010: fotos del equipo subidas desde el panel
--   team_member_photos   la imagen de cada integrante (una por integrante), guardada en la base: así se
--                        respalda junto con todo lo demás y no se pierde al reconstruir los contenedores.
--   La API la sirve en /api/team/photo/<id>?v=… y team_members.photo_url apunta ahí. Las fotos de ejemplo
--   (assets/equipo/…) siguen funcionando: photo_url puede ser una ruta del sitio o una URL.
--   Ver qué integrantes tienen foto subida:
--     SELECT m.name, p.mime, octet_length(p.data) AS bytes, p.updated_at
--       FROM team_member_photos p JOIN team_members m ON m.id = p.member_id;
-- =====================================================================================================
CREATE TABLE team_member_photos (
  member_id  INT          PRIMARY KEY REFERENCES team_members (id) ON DELETE CASCADE,
  mime       VARCHAR(20)  NOT NULL CONSTRAINT foto_tipo_imagen CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png')),
  data       BYTEA        NOT NULL CONSTRAINT foto_hasta_2mb CHECK (octet_length(data) BETWEEN 1 AND 2097152),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
