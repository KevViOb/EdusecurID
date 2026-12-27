// POST /api/admin-recuperar-contrasena · Auditor: nueva temporal, cambio obligatorio e intentos en 0
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { aBytea, crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { cerrarSesiones, exigirRol } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { crearCredencial, generarTemporal } from '../lib/pbkdf2.mjs';

export const config = { path: '/api/admin-recuperar-contrasena' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const auditor = await exigirRol(req, admin, 'auditor');
  const { usuario_id } = await leerCuerpo(req, esquemas.soloUsuario);

  const temporal = generarTemporal();
  const { sal, hash, iteraciones } = await crearCredencial(temporal);
  const { data, error } = await admin.from('credenciales').update({
    hash_pbkdf2: aBytea(hash), sal: aBytea(sal), iteraciones, contrasena_temporal: true,
    intentos_fallidos: 0, bloqueado_hasta: null, actualizado_en: new Date().toISOString(),
  }).eq('usuario_id', usuario_id).select('usuario_id');
  if (error) throw new Error(`credenciales: ${error.message}`);
  if (!data.length) throw new ErrorApi(404, 'USUARIO_NO_EXISTE', 'El usuario no existe.');

  await cerrarSesiones(admin, usuario_id);
  await registrarEvento(admin, auditor.usuario_id, 'recuperacion_contrasena', { usuario_id });
  return responderJson(200, { contrasena_temporal: temporal });
});
