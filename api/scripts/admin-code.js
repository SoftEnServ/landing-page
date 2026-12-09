// Fija (o cambia) el código de acceso al panel de administración. Cierra las sesiones abiertas.
//   docker compose exec api node scripts/admin-code.js 123456
import { setCode } from '../src/admin-auth.js';
import { pool } from '../src/db.js';

const code = process.argv[2] ?? '';
try {
  await setCode(code);
  console.log('Código de administración actualizado. Las sesiones abiertas se cerraron.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
