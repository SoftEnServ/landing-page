-- =====================================================================================================
-- 009: el código del panel se guarda a la vista (se gestiona directo en la base) y el bloqueo pasa a ser
--      al 3.er intento fallido, hasta desbloquear a mano.
--
--   Ver el código:        SELECT code, updated_at FROM admin_access;
--   Fijar o cambiarlo:    INSERT INTO admin_access (id, code) VALUES (1, '482915')
--                           ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, updated_at = NOW();
--   Ver bloqueos:         SELECT * FROM admin_bloqueos;
--   Desbloquear una IP:   DELETE FROM admin_attempts WHERE NOT ok AND ip = '190.1.2.3';
--   Desbloquear todo:     DELETE FROM admin_attempts WHERE NOT ok;
-- =====================================================================================================

-- El hash anterior no se puede convertir en el número: el código hay que volver a fijarlo
DELETE FROM admin_access;
ALTER TABLE admin_access DROP COLUMN code_hash;
ALTER TABLE admin_access ADD COLUMN code CHAR(6) NOT NULL
  CONSTRAINT codigo_admin_6_digitos CHECK (code ~ '^[0-9]{6}$');

-- Al cambiar el código se cierran las sesiones abiertas del panel
CREATE FUNCTION admin_code_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.code IS DISTINCT FROM OLD.code THEN
    NEW.updated_at = NOW();
    DELETE FROM admin_sessions;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_admin_code_changed BEFORE INSERT OR UPDATE ON admin_access
  FOR EACH ROW EXECUTE FUNCTION admin_code_changed();

-- IP bloqueadas: 3 o más intentos fallidos desde su último acceso correcto
CREATE VIEW admin_bloqueos AS
  SELECT host(a.ip) AS ip, COUNT(*) AS intentos_fallidos, MIN(a.created_at) AS primero, MAX(a.created_at) AS ultimo
    FROM admin_attempts a
   WHERE NOT a.ok
     AND a.created_at > COALESCE((SELECT MAX(b.created_at) FROM admin_attempts b WHERE b.ok AND b.ip IS NOT DISTINCT FROM a.ip), '-infinity')
   GROUP BY a.ip
  HAVING COUNT(*) >= 3;
