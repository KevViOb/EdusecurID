// Lecturas directas con RLS (sin función): títulos, aprobaciones y la llave cifrada propia
import { supabase } from './supabase.js';
import { byteaABase64 } from '../cripto/codificacion.js';

export async function listarTitulos() {
  const { data, error } = await supabase.from('titulos')
    .select('titulo_id, usuario_id, contenido, hash_sha512, estado, version, codigo_qr, creado_en, revocado_en, perfiles(nombre_completo, correo), aprobaciones(factor, puntaje, contingencia, aprobado_en)')
    .order('creado_en', { ascending: false });
  if (error) throw error;
  return data;
}

export async function leerMiLlave(factor) {
  const { data, error } = await supabase.from('llaves_rsa')
    .select('llave_rsa_id, privada_cifrada, nonce_aes_gcm, sal_pin, iteraciones_pin').eq('factor', factor).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    llave_rsa_id: data.llave_rsa_id, iteraciones_pin: data.iteraciones_pin,
    privada_cifrada: byteaABase64(data.privada_cifrada), nonce_aes_gcm: byteaABase64(data.nonce_aes_gcm), sal_pin: byteaABase64(data.sal_pin),
  };
}

export const ETIQUETA_ESTADO = {
  pendiente: 'Pendiente', aprobado_profesor: 'Aprobado por profesor', emitido: 'Emitido', revocado: 'Revocado',
};

export const hashCorto = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;
