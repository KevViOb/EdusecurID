// POST /api/login · Contraseña (S1) con PBKDF2-SHA-512 de 1.200.000 iteraciones
import { randomBytes } from 'node:crypto';
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { aBytea, crearClienteAdmin, deBytea } from '../lib/supabase-admin.mjs';
import { derivarContrasena, hashesIguales } from '../lib/pbkdf2.mjs';
import { crearPresesion, emitirSesion } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { FACTOR_POR_ROL } from '../lib/plantillas.mjs';
import {
  buscarCuentaPorCorreo, confirmarIngreso, credencialEnBytes, reservarIntento, segundosBloqueo, tieneFactorRegistrado,
} from '../lib/cuentas.mjs';

// Sal ficticia: si el correo no existe se deriva igual, para que el tiempo no delate qué correos existen (A2)
const SAL_FICTICIA = Buffer.alloc(16, 7);
const MENSAJE_GENERICO = 'Correo o contraseña incorrectos.';

export const config = { path: '/api/login' };

export default crearManejador('POST', async (req) => {
  const { correo, contrasena } = await leerCuerpo(req, esquemas.login);
  const admin = crearClienteAdmin();
  const cuenta = await buscarCuentaPorCorreo(admin, correo);

  if (!cuenta) {
    await derivarContrasena(contrasena, SAL_FICTICIA);
    await registrarEvento(admin, null, 'ingreso_fallido', { motivo: 'correo_desconocido' });
    throw new ErrorApi(401, 'CREDENCIALES_INVALIDAS', MENSAJE_GENERICO);
  }
  // El intento se cuenta antes del PBKDF2; un acierto lo devuelve a 0 (D4: tras 5 fallos, 1 minuto bloqueada)
  if (!(await reservarIntento(admin, cuenta.usuario_id))) lanzarBloqueo(cuenta.credenciales);

  const { hash, sal, iteraciones } = credencialEnBytes(cuenta.credenciales);
  const calculado = await derivarContrasena(contrasena, sal, iteraciones);
  if (!hashesIguales(calculado, hash)) {
    await registrarEvento(admin, cuenta.usuario_id, 'ingreso_fallido', { motivo: 'contrasena' });
    throw new ErrorApi(401, 'CREDENCIALES_INVALIDAS', MENSAJE_GENERICO);
  }
  if (!(await confirmarIngreso(admin, cuenta.usuario_id))) lanzarBloqueo(cuenta.credenciales);
  return responderJson(200, await decidirSiguientePaso(admin, cuenta));
});

// 423 a propósito: la demo muestra el bloqueo (D4). Revela que el correo existe: deficiencia declarada.
function lanzarBloqueo(credencial) {
  const segundos = segundosBloqueo(credencial) || 60;
  throw new ErrorApi(423, 'CUENTA_BLOQUEADA', 'Demasiados intentos. La cuenta está bloqueada 1 minuto.', { segundos });
}

// Temporal → cambio obligatorio; Auditor con voz → reto RSA; el resto → sesión
async function decidirSiguientePaso(admin, cuenta) {
  const perfil = { usuario_id: cuenta.usuario_id, nombre_completo: cuenta.nombre_completo, rol: cuenta.rol };
  if (cuenta.credenciales.contrasena_temporal) {
    return { estado: 'cambiar_contrasena', presesion: crearPresesion(cuenta.usuario_id, 'cambiar'), perfil };
  }

  const factor = FACTOR_POR_ROL[cuenta.rol];
  const registrado = factor ? await tieneFactorRegistrado(admin, cuenta.usuario_id, factor) : true;
  if (cuenta.rol === 'auditor' && registrado) {
    return { estado: 'requiere_voz', ...(await crearReto(admin, cuenta.usuario_id)), perfil };
  }

  const sesion = await emitirSesion(admin, cuenta.correo);
  // Deficiencia 12: un auditor sin voz registrada entra solo con contraseña para registrarla
  await registrarEvento(admin, cuenta.usuario_id, 'ingreso_ok', { metodo: 'contrasena', sin_factor: !registrado });
  return { estado: 'ok', sesion, perfil, requiere_registro: !registrado };
}

// Reto de 32 bytes de un solo uso (T6) + la llave privada cifrada del Auditor para firmarlo
async function crearReto(admin, usuarioId) {
  const reto = randomBytes(32);
  const { data, error } = await admin.from('retos_ingreso')
    .insert({ usuario_id: usuarioId, reto: aBytea(reto) }).select('reto_id').single();
  if (error) throw new Error(`retos_ingreso: ${error.message}`);

  const { data: llave, error: errorLlave } = await admin.from('llaves_rsa')
    .select('llave_rsa_id, privada_cifrada, nonce_aes_gcm, sal_pin, iteraciones_pin')
    .eq('usuario_id', usuarioId).eq('factor', 'voz').single();
  if (errorLlave) throw new Error(`llaves_rsa: ${errorLlave.message}`);

  return {
    presesion: crearPresesion(usuarioId, 'voz', { reto_id: data.reto_id }),
    reto_id: data.reto_id,
    reto: reto.toString('base64url'),
    llave: {
      llave_rsa_id: llave.llave_rsa_id,
      privada_cifrada: deBytea(llave.privada_cifrada).toString('base64'),
      nonce_aes_gcm: deBytea(llave.nonce_aes_gcm).toString('base64'),
      sal_pin: deBytea(llave.sal_pin).toString('base64'),
      iteraciones_pin: llave.iteraciones_pin,
    },
  };
}
