// Operaciones de cuenta compartidas por login, login-voz y cambiar-contrasena
import { registrarEvento } from './bitacora.mjs';
import { deBytea } from './supabase-admin.mjs';
import { cerrarSesiones } from './sesion.mjs';

export async function buscarCuentaPorCorreo(admin, correo) {
  const { data, error } = await admin.from('perfiles')
    .select('usuario_id, nombre_completo, correo, rol, credenciales(hash_pbkdf2, sal, iteraciones, contrasena_temporal, bloqueado_hasta)')
    .eq('correo', correo).maybeSingle();
  if (error) throw new Error(`perfiles: ${error.message}`);
  return data && data.credenciales ? data : null;
}

export async function buscarCuentaPorId(admin, usuarioId) {
  const { data, error } = await admin.from('perfiles')
    .select('usuario_id, nombre_completo, correo, rol, credenciales(hash_pbkdf2, sal, iteraciones, contrasena_temporal, bloqueado_hasta)')
    .eq('usuario_id', usuarioId).maybeSingle();
  if (error) throw new Error(`perfiles: ${error.message}`);
  return data && data.credenciales ? data : null;
}

export function credencialEnBytes(credencial) {
  return { hash: deBytea(credencial.hash_pbkdf2), sal: deBytea(credencial.sal), iteraciones: credencial.iteraciones };
}

// Segundos que faltan de bloqueo, o 0 si la cuenta está libre
export function segundosBloqueo(credencial) {
  if (!credencial.bloqueado_hasta) return 0;
  const resta = new Date(credencial.bloqueado_hasta).getTime() - Date.now();
  return resta > 0 ? Math.ceil(resta / 1000) : 0;
}

// Contador atómico en Postgres (D3/D4); si llegó a 5, queda bloqueada 1 minuto
export async function contarFallo(admin, usuarioId, motivo) {
  const { data, error } = await admin.rpc('registrar_intento_fallido', { p_usuario_id: usuarioId });
  if (error) throw new Error(`intento_fallido: ${error.message}`);
  const fila = Array.isArray(data) ? data[0] : data;
  const bloqueada = fila?.bloqueado_hasta && new Date(fila.bloqueado_hasta) > new Date() && fila.intentos === 0;
  if (bloqueada) await cerrarSesiones(admin, usuarioId);
  await registrarEvento(admin, usuarioId, bloqueada ? 'bloqueo' : 'ingreso_fallido', { motivo });
  return { bloqueada };
}

// Reserva el intento antes de derivar (QA): con peticiones en paralelo no se prueban más de 5 contraseñas
export async function reservarIntento(admin, usuarioId) {
  const { data, error } = await admin.rpc('reservar_intento', { p_usuario_id: usuarioId });
  if (error) throw new Error(`reservar_intento: ${error.message}`);
  if (data === 'bloqueo_nuevo') await registrarEvento(admin, usuarioId, 'bloqueo', { motivo: 'cinco_fallos' });
  return data === 'ok';
}

// Éxito: contador a 0, salvo que otra petición haya bloqueado la cuenta mientras tanto
export async function confirmarIngreso(admin, usuarioId) {
  const { data, error } = await admin.rpc('confirmar_ingreso', { p_usuario_id: usuarioId });
  if (error) throw new Error(`confirmar_ingreso: ${error.message}`);
  return data === true;
}


export async function tieneFactorRegistrado(admin, usuarioId, factor) {
  const { count, error } = await admin.from('llaves_rsa')
    .select('llave_rsa_id', { count: 'exact', head: true }).eq('usuario_id', usuarioId).eq('factor', factor);
  if (error) throw new Error(`llaves_rsa: ${error.message}`);
  return count > 0;
}
