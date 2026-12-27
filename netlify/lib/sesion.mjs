// Sesión de Supabase (T5), rol del usuario y pre-sesión HMAC-SHA-512 de 3 minutos
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ErrorApi } from './respuestas.mjs';
import { crearClienteCanje } from './supabase-admin.mjs';
import { leerVariable } from './entorno.mjs';

const DURACION_PRESESION_MS = 3 * 60 * 1000;

// Lee el JWT de Supabase del encabezado y devuelve el perfil del usuario
export async function obtenerUsuario(req, admin) {
  const encabezado = req.headers.get('authorization') ?? '';
  const token = encabezado.startsWith('Bearer ') ? encabezado.slice(7) : '';
  if (!token) throw new ErrorApi(401, 'SIN_SESION', 'Inicie sesión para continuar.');

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) throw new ErrorApi(401, 'SESION_INVALIDA', 'Su sesión venció. Inicie sesión de nuevo.');
  await exigirSesionEmitida(admin, token, data.user.id);

  const { data: perfil, error: errorPerfil } = await admin
    .from('perfiles').select('usuario_id, nombre_completo, correo, rol')
    .eq('usuario_id', data.user.id).single();
  if (errorPerfil || !perfil) throw new ErrorApi(403, 'SIN_PERFIL', 'El usuario no tiene perfil en EduSecurID.');
  return perfil;
}

export async function exigirRol(req, admin, ...roles) {
  const perfil = await obtenerUsuario(req, admin);
  if (!roles.includes(perfil.rol)) {
    throw new ErrorApi(403, 'ROL_NO_PERMITIDO', 'Su rol no puede hacer esta operación.');
  }
  return perfil;
}

// Emite la sesión sin enviar correo: enlace mágico generado y canjeado en el servidor
export async function emitirSesion(admin, correo) {
  const { data: enlace, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: correo });
  if (error) throw new Error(`generateLink: ${error.message}`);

  const canje = crearClienteCanje();
  const { data, error: errorCanje } = await canje.auth.verifyOtp({
    token_hash: enlace.properties.hashed_token,
    type: 'magiclink',
  });
  if (errorCanje || !data?.session) throw new Error(`verifyOtp: ${errorCanje?.message ?? 'sin sesión'}`);
  const { access_token, refresh_token, expires_at } = data.session;

  // Solo las sesiones registradas aquí valen para RLS (uid_sesion) y para las funciones
  const { error: errorRegistro } = await admin.from('sesiones_emitidas')
    .insert({ session_id: leerSessionId(access_token), usuario_id: data.session.user.id });
  if (errorRegistro) throw new Error(`sesiones_emitidas: ${errorRegistro.message}`);
  return { access_token, refresh_token, expires_at };
}

// Cierra las sesiones del usuario (recuperación, cambio de contraseña, bloqueo); puede conservar la actual
export async function cerrarSesiones(admin, usuarioId, sessionIdQueSeConserva = null) {
  let consulta = admin.from('sesiones_emitidas').delete().eq('usuario_id', usuarioId);
  if (sessionIdQueSeConserva) consulta = consulta.neq('session_id', sessionIdQueSeConserva);
  const { error } = await consulta;
  if (error) throw new Error(`sesiones_emitidas: ${error.message}`);
}

// El JWT ya fue validado por getUser; aquí solo se lee su session_id
export function leerSessionId(token) {
  const carga = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  return carga.session_id;
}

// Rechaza sesiones que no emitió login/login-voz (por ejemplo, una contraseña propia de Supabase Auth)
async function exigirSesionEmitida(admin, token, usuarioId) {
  const { data, error } = await admin.from('sesiones_emitidas').select('session_id')
    .eq('session_id', leerSessionId(token)).eq('usuario_id', usuarioId).maybeSingle();
  if (error) throw new Error(`sesiones_emitidas: ${error.message}`);
  if (!data) throw new ErrorApi(401, 'SESION_INVALIDA', 'Su sesión ya no es válida. Inicie sesión de nuevo.');
}

// Pre-sesión: solo sirve para login-voz y cambiar-contrasena
export function crearPresesion(usuarioId, proposito, extra = {}) {
  const cuerpo = Buffer.from(JSON.stringify({
    usuario_id: usuarioId, proposito, vence: Date.now() + DURACION_PRESESION_MS, ...extra,
  })).toString('base64url');
  return `${cuerpo}.${firmarHmac(cuerpo)}`;
}

export function verificarPresesion(token, proposito) {
  const [cuerpo, firma] = String(token ?? '').split('.');
  if (!cuerpo || !firma) throw new ErrorApi(401, 'PRESESION_INVALIDA', 'Vuelva a ingresar su contraseña.');
  const esperada = Buffer.from(firmarHmac(cuerpo));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) {
    throw new ErrorApi(401, 'PRESESION_INVALIDA', 'Vuelva a ingresar su contraseña.');
  }
  const datos = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'));
  if (datos.proposito !== proposito || datos.vence < Date.now()) {
    throw new ErrorApi(401, 'PRESESION_VENCIDA', 'Pasaron más de 3 minutos. Vuelva a ingresar su contraseña.');
  }
  return datos;
}

function firmarHmac(texto) {
  return createHmac('sha512', leerVariable('ESID_SECRETO_PRESESION')).update(texto).digest('base64url');
}
