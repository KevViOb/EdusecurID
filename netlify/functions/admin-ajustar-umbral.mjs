// POST /api/admin-ajustar-umbral · Auditor: + o − 5 puntos con bloqueo optimista (D6, T7)
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';

export const config = { path: '/api/admin-ajustar-umbral' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const auditor = await exigirRol(req, admin, 'auditor');
  const { factor, delta, version } = await leerCuerpo(req, esquemas.ajustarUmbral);
  const { data, error } = await admin.rpc('ajustar_umbral', {
    p_factor: factor, p_delta: delta, p_version: version, p_usuario_id: auditor.usuario_id,
  });
  if (error?.message?.includes('CONFLICTO_VERSION')) {
    throw new ErrorApi(409, 'CONFLICTO_VERSION', 'Otro auditor cambió este umbral. Se recargará el valor actual.');
  }
  if (error) throw new Error(`ajustar_umbral: ${error.message}`);
  const fila = Array.isArray(data) ? data[0] : data;
  return responderJson(200, { factor, umbral: Number(fila.umbral), version: fila.version });
});
