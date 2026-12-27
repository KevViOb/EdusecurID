// POST /api/cambiar-contrasena · con pre-sesión (contraseña temporal) o con sesión normal
import { crearManejador, ErrorApi, responderVacio } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { aBytea, crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { crearCredencial, derivarContrasena, hashesIguales, revisarPolitica } from '../lib/pbkdf2.mjs';
import { cerrarSesiones, leerSessionId, obtenerUsuario, verificarPresesion } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { buscarCuentaPorId, contarFallo, credencialEnBytes, segundosBloqueo } from '../lib/cuentas.mjs';

export const config = { path: '/api/cambiar-contrasena' };

export default crearManejador('POST', async (req) => {
  const cuerpo = await leerCuerpo(req, esquemas.cambiarContrasena);
  const admin = crearClienteAdmin();
  const usuarioId = cuerpo.presesion
    ? verificarPresesion(cuerpo.presesion, 'cambiar').usuario_id
    : (await obtenerUsuario(req, admin)).usuario_id;

  const cuenta = await buscarCuentaPorId(admin, usuarioId);
  if (!cuenta) throw new ErrorApi(404, 'USUARIO_NO_EXISTE', 'El usuario no existe.');
  if (segundosBloqueo(cuenta.credenciales) > 0) throw new ErrorApi(423, 'CUENTA_BLOQUEADA', 'La cuenta está bloqueada. Espere un minuto.');

  const faltas = revisarPolitica(cuerpo.nueva);
  if (faltas.length) throw new ErrorApi(422, 'POLITICA_CONTRASENA', `La contraseña nueva necesita: ${faltas.join(', ')}.`, { faltas });
  if (cuerpo.nueva === cuerpo.actual) throw new ErrorApi(422, 'POLITICA_CONTRASENA', 'La contraseña nueva debe ser distinta de la actual.');

  const { hash, sal, iteraciones } = credencialEnBytes(cuenta.credenciales);
  if (!hashesIguales(await derivarContrasena(cuerpo.actual, sal, iteraciones), hash)) {
    await contarFallo(admin, usuarioId, 'cambio_contrasena');
    throw new ErrorApi(401, 'CREDENCIALES_INVALIDAS', 'La contraseña actual no es correcta.');
  }

  const nueva = await crearCredencial(cuerpo.nueva);
  const { error } = await admin.from('credenciales').update({
    hash_pbkdf2: aBytea(nueva.hash), sal: aBytea(nueva.sal), iteraciones: nueva.iteraciones,
    contrasena_temporal: false, intentos_fallidos: 0, bloqueado_hasta: null, actualizado_en: new Date().toISOString(),
  }).eq('usuario_id', usuarioId);
  if (error) throw new Error(`credenciales: ${error.message}`);

  // Las demás sesiones abiertas de esa cuenta dejan de valer; la del cambio voluntario se conserva
  const token = (req.headers.get('authorization') ?? '').slice(7);
  await cerrarSesiones(admin, usuarioId, cuerpo.presesion ? null : leerSessionId(token));
  await registrarEvento(admin, usuarioId, 'cambio_contrasena', { era_temporal: cuenta.credenciales.contrasena_temporal });
  return responderVacio();
});
