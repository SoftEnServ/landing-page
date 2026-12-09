-- =====================================================================================================
-- 008: acceso al panel de administración (admin.softenserv.cl)
--   admin_access     el código de acceso de 6 dígitos, guardado como hash (scrypt): nunca en texto plano.
--                    Se fija con:  docker compose exec api node scripts/admin-code.js 123456
--   admin_sessions   sesiones abiertas del panel (se guarda el hash del token, no el token)
--   admin_attempts   intentos de acceso (para bloquear a quien prueba códigos al azar)
-- =====================================================================================================

CREATE TABLE admin_access (
  id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),   -- una sola fila
  code_hash  TEXT        NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_sessions (
  id          BIGSERIAL PRIMARY KEY,
  token_hash  CHAR(64)    NOT NULL UNIQUE,   -- sha256 del token
  kind        VARCHAR(10) NOT NULL CHECK (kind IN ('ticket', 'session')),
  -- ticket: pase de un solo uso y 60 segundos para abrir el panel en su pestaña; session: la sesión del panel
  ip          INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX admin_sessions_expires_idx ON admin_sessions (expires_at);

CREATE TABLE admin_attempts (
  id         BIGSERIAL PRIMARY KEY,
  ip         INET,
  ok         BOOLEAN     NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX admin_attempts_ip_idx ON admin_attempts (ip, created_at);
