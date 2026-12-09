-- =====================================================================================================
-- 014: lo que necesita el panel para Proyectos y Mensajes
--   projects.active          FALSE = el proyecto no se muestra en la página (se conserva)
--   contact_requests.read_at cuándo se leyó el mensaje en el panel (NULL = sin leer)
-- =====================================================================================================
ALTER TABLE projects ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE contact_requests ADD COLUMN read_at TIMESTAMPTZ;
