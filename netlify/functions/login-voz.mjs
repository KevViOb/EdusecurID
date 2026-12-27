// POST /api/login-voz · Auditor: voz contra la plantilla + firma RSA A3 del reto de un solo uso (D1, T6)
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { crearClienteAdmin, deBytea } from '../lib/supabase-admin.mjs';
import { emitirSesion, verificarPresesion } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { cargarPlantilla, leerUmbral } from '../lib/plantillas.mjs';
import { compararCaracteristicas } from '../lib/biometria.mjs';
import { mensajeReto, verificarFirma } from '../lib/rsa.mjs';
import { buscarCuentaPorId, confirmarIngreso, contarFallo, segundosBloqueo } from '../lib/cuentas.mjs';

export const config = { path: '/api/login-voz' };

export default crearManejador('POST', async (req) => {
  const cuerpo = await leerCuerpo(req, esquemas.loginVoz);
  const presesion = verificarPresesion(cuerpo.presesion, 'voz');
  if (presesion.reto_id !== cuerpo.reto_id) throw new ErrorApi(401, 'RETO_INVALIDO', 'El reto no corresponde a este ingreso.');

  const admin = crearClienteAdmin();
  const usuarioId = presesion.usuario_id;
  const cuenta = await buscarCuentaPorId(admin, usuarioId);
  if (!cuenta || cuenta.rol !== 'auditor') throw new ErrorApi(403, 'ROL_NO_PERMITIDO', 'Solo el Auditor entra con voz.');
  if (segundosBloqueo(cuenta.credenciales) > 0) throw new ErrorApi(423, 'CUENTA_BLOQUEADA', 'La cuenta está bloqueada. Espere un minuto.');

  // 1) Voz: el puntaje se calcula aquí, nunca en el navegador (T1)
  const plantilla = await cargarPlantilla(admin, usuarioId, 'voz');
  const umbral = await leerUmbral(admin, 'voz');
  const puntaje = compararCaracteristicas('voz', plantilla, cuerpo.caracteristicas);
  if (puntaje < umbral) {
    await registrarEvento(admin, usuarioId, 'reto_voz_fallido', { motivo: 'voz', puntaje, umbral });
    await contarFallo(admin, usuarioId, 'voz');
    throw new ErrorApi(401, 'VOZ_NO_COINCIDE', `La voz no alcanzó el umbral (${puntaje} % de ${umbral} %).`, { puntaje, umbral });
  }

  // 2) Reto: se consume en la misma operación que lo valida (no se puede usar dos veces)
  const { data: reto, error } = await admin.rpc('consumir_reto', { p_reto_id: cuerpo.reto_id, p_usuario_id: usuarioId });
  if (error) throw new Error(`consumir_reto: ${error.message}`);
  if (!reto) throw new ErrorApi(401, 'RETO_VENCIDO', 'El reto venció o ya se usó. Vuelva a ingresar su contraseña.');

  // 3) Firma RSA A3 del reto con la llave pública registrada
  const { data: llave, error: errorLlave } = await admin.from('llaves_rsa')
    .select('llave_publica').eq('usuario_id', usuarioId).eq('factor', 'voz').single();
  if (errorLlave) throw new Error(`llaves_rsa: ${errorLlave.message}`);
  if (!verificarFirma(llave.llave_publica, mensajeReto(cuerpo.reto_id, deBytea(reto)), cuerpo.firma_rsa)) {
    await registrarEvento(admin, usuarioId, 'reto_voz_fallido', { motivo: 'firma_rsa' });
    await contarFallo(admin, usuarioId, 'firma_reto');
    throw new ErrorApi(401, 'FIRMA_INVALIDA', 'La firma del reto no es válida.');
  }

  if (!(await confirmarIngreso(admin, usuarioId))) throw new ErrorApi(423, 'CUENTA_BLOQUEADA', 'La cuenta está bloqueada. Espere un minuto.');
  await registrarEvento(admin, usuarioId, 'reto_voz_ok', { puntaje, umbral });
  const sesion = await emitirSesion(admin, cuenta.correo);
  await registrarEvento(admin, usuarioId, 'ingreso_ok', { metodo: 'contrasena_voz_rsa' });
  return responderJson(200, {
    estado: 'ok', sesion, puntaje, umbral,
    perfil: { usuario_id: usuarioId, nombre_completo: cuenta.nombre_completo, rol: cuenta.rol },
  });
});
