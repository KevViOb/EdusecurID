// POST /api/registrar-factor · Profesor (firma), Director (rostro) o Auditor (voz), una sola vez (D1)
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemaCaracteristicas, esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { aBytea, crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { cifrarPlantilla, FACTOR_POR_ROL } from '../lib/plantillas.mjs';
import { crearPlantilla } from '../lib/biometria.mjs';
import { cargarLlavePublica } from '../lib/rsa.mjs';

const VIOLACION_UNICA = '23505';

export const config = { path: '/api/registrar-factor' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const perfil = await exigirRol(req, admin, 'profesor', 'director', 'auditor');
  const cuerpo = await leerCuerpo(req, esquemas.registrarFactor);
  if (FACTOR_POR_ROL[perfil.rol] !== cuerpo.factor) {
    throw new ErrorApi(403, 'FACTOR_NO_CORRESPONDE', `El rol ${perfil.rol} registra ${FACTOR_POR_ROL[perfil.rol]}.`);
  }
  validarEntradas(cuerpo);

  const plantilla = crearPlantilla(cuerpo.factor, cuerpo.capturas);
  const { error } = await admin.from('plantillas_biometricas').insert({
    usuario_id: perfil.usuario_id, factor: cuerpo.factor, ...cifrarPlantilla(perfil.usuario_id, cuerpo.factor, plantilla),
  });
  if (error?.code === VIOLACION_UNICA) throw new ErrorApi(409, 'YA_REGISTRADO', 'Este factor ya fue registrado y no se puede reemplazar.');
  if (error) throw new Error(`plantillas: ${error.message}`);

  const { data: llave, error: errorLlave } = await admin.from('llaves_rsa').insert({
    usuario_id: perfil.usuario_id, factor: cuerpo.factor, llave_publica: cuerpo.llave_publica,
    privada_cifrada: aBytea(Buffer.from(cuerpo.privada_cifrada, 'base64')),
    nonce_aes_gcm: aBytea(Buffer.from(cuerpo.nonce_aes_gcm, 'base64')),
    sal_pin: aBytea(Buffer.from(cuerpo.sal_pin, 'base64')), iteraciones_pin: cuerpo.iteraciones_pin,
  }).select('llave_rsa_id').single();
  if (errorLlave) {
    // Sin transacciones entre dos inserciones de PostgREST: se deshace a mano la plantilla
    await admin.from('plantillas_biometricas').delete().eq('usuario_id', perfil.usuario_id).eq('factor', cuerpo.factor);
    if (errorLlave.code === VIOLACION_UNICA) throw new ErrorApi(409, 'YA_REGISTRADO', 'Este factor ya fue registrado.');
    throw new Error(`llaves_rsa: ${errorLlave.message}`);
  }

  await registrarEvento(admin, perfil.usuario_id, 'registro_factor', { factor: cuerpo.factor, llave_rsa_id: llave.llave_rsa_id, bits: 1024 });
  return responderJson(201, { llave_rsa_id: llave.llave_rsa_id });
});

function validarEntradas(cuerpo) {
  const esquema = esquemaCaracteristicas[cuerpo.factor];
  if (!cuerpo.capturas.every((c) => esquema.safeParse(c).success)) {
    throw new ErrorApi(400, 'DATOS_INVALIDOS', 'Las capturas biométricas no tienen el formato esperado.');
  }
  try {
    cargarLlavePublica(cuerpo.llave_publica);
  } catch {
    throw new ErrorApi(400, 'LLAVE_INVALIDA', 'La llave pública debe ser RSA de 1024 bits.');
  }
  if (Buffer.from(cuerpo.nonce_aes_gcm, 'base64').length !== 12 || Buffer.from(cuerpo.sal_pin, 'base64').length < 16) {
    throw new ErrorApi(400, 'DATOS_INVALIDOS', 'Nonce o sal del PIN con largo incorrecto.');
  }
}
