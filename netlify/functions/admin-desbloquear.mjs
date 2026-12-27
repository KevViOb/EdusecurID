// POST /api/admin-desbloquear · Auditor: quita el bloqueo y pone los intentos en 0 (D4)
import { crearManejador, ErrorApi, responderVacio } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';

export const config = { path: '/api/admin-desbloquear' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const auditor = await exigirRol(req, admin, 'auditor');
  const { usuario_id } = await leerCuerpo(req, esquemas.soloUsuario);
  const { data, error } = await admin.from('credenciales')
    .update({ intentos_fallidos: 0, bloqueado_hasta: null, actualizado_en: new Date().toISOString() })
    .eq('usuario_id', usuario_id).select('usuario_id');
  if (error) throw new Error(`credenciales: ${error.message}`);
  if (!data.length) throw new ErrorApi(404, 'USUARIO_NO_EXISTE', 'El usuario no existe.');
  await registrarEvento(admin, auditor.usuario_id, 'desbloqueo', { usuario_id });
  return responderVacio();
});
