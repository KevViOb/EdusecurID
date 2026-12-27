// Plantillas biométricas cifradas con AES-256-GCM (clave HKDF «esid/plantillas/v1», AAD = usuario_id|factor)
import { ErrorApi } from './respuestas.mjs';
import { ETIQUETAS, cifrarAesGcm, derivarClaveHija, descifrarAesGcm } from './hkdf.mjs';
import { aBytea, deBytea } from './supabase-admin.mjs';

const aad = (usuarioId, factor) => `${usuarioId}|${factor}`;

export function cifrarPlantilla(usuarioId, factor, plantilla) {
  const clave = derivarClaveHija(ETIQUETAS.plantillas);
  const { nonce, cifrado } = cifrarAesGcm(clave, Buffer.from(JSON.stringify(plantilla)), aad(usuarioId, factor));
  return { plantilla_cifrada: aBytea(cifrado), nonce_aes_gcm: aBytea(nonce) };
}

// Devuelve la plantilla descifrada; solo vive en memoria de la función durante la comparación
export async function cargarPlantilla(admin, usuarioId, factor) {
  const { data, error } = await admin.from('plantillas_biometricas')
    .select('plantilla_cifrada, nonce_aes_gcm').eq('usuario_id', usuarioId).eq('factor', factor).maybeSingle();
  if (error) throw new Error(`plantillas: ${error.message}`);
  if (!data) throw new ErrorApi(409, 'FACTOR_NO_REGISTRADO', `Todavía no registró su ${factor}.`);
  const clave = derivarClaveHija(ETIQUETAS.plantillas);
  const claro = descifrarAesGcm(clave, deBytea(data.nonce_aes_gcm), deBytea(data.plantilla_cifrada), aad(usuarioId, factor));
  return JSON.parse(claro.toString('utf8'));
}

export async function leerUmbral(admin, factor) {
  const { data, error } = await admin.from('configuracion_umbrales').select('umbral').eq('factor', factor).single();
  if (error) throw new Error(`umbrales: ${error.message}`);
  return Number(data.umbral);
}

export const FACTOR_POR_ROL = { profesor: 'firma', director: 'rostro', auditor: 'voz' };
