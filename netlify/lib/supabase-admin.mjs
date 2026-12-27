// Cliente de Supabase con la clave secreta. Solo existe en las funciones de Netlify:
// salta RLS, así que cada función valida antes sesión, rol y datos.
import { createClient } from '@supabase/supabase-js';
import { leerVariable } from './entorno.mjs';

const OPCIONES = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export function crearClienteAdmin() {
  return createClient(leerVariable('SUPABASE_URL'), leerVariable('SUPABASE_SECRET_KEY'), OPCIONES);
}

// Cliente aparte, de un solo uso, para canjear el enlace mágico (T5): verifyOtp deja la
// sesión del usuario dentro del cliente y no debe contaminar al cliente administrador.
export function crearClienteCanje() {
  return createClient(leerVariable('SUPABASE_URL'), leerVariable('SUPABASE_SECRET_KEY'), OPCIONES);
}

// PostgREST recibe y devuelve bytea como texto hexadecimal con prefijo \x
export function aBytea(bytes) {
  return '\\x' + Buffer.from(bytes).toString('hex');
}

export function deBytea(texto) {
  if (typeof texto !== 'string' || !texto.startsWith('\\x')) {
    throw new Error('Valor bytea inesperado');
  }
  return Buffer.from(texto.slice(2), 'hex');
}
