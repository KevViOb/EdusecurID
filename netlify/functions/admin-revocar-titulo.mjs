// POST /api/admin-revocar-titulo · Auditor: revoca con bloqueo optimista; queda en la bitácora con el motivo
import { crearManejador, ErrorApi, responderVacio } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';

export const config = { path: '/api/admin-revocar-titulo' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const auditor = await exigirRol(req, admin, 'auditor');
  const { titulo_id, version, motivo } = await leerCuerpo(req, esquemas.revocarTitulo);
  const { error } = await admin.rpc('revocar_titulo', {
    p_titulo_id: titulo_id, p_version: version, p_usuario_id: auditor.usuario_id, p_motivo: motivo,
  });
  if (error?.message?.includes('CONFLICTO_VERSION')) {
    throw new ErrorApi(409, 'CONFLICTO_VERSION', 'El título cambió mientras tanto o ya estaba revocado.');
  }
  if (error) throw new Error(`revocar_titulo: ${error.message}`);
  return responderVacio();
});
