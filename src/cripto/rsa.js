// RSA 1024 (A1 firma, A2 rostro, A3 voz) con RSASSA-PKCS1-v1_5 + SHA-512 (T3), en WebCrypto
import { base64ABytes, bytesABase64 } from './codificacion.js';

const ALGORITMO = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' };
export const BITS_RSA = 1024;

export async function generarParRsa() {
  const par = await crypto.subtle.generateKey(
    { ...ALGORITMO, modulusLength: BITS_RSA, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify'],
  );
  const spki = await crypto.subtle.exportKey('spki', par.publicKey);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', par.privateKey);
  return { publicaBase64: bytesABase64(spki), pkcs8, privada: par.privateKey };
}

export async function firmarTexto(llavePrivada, texto) {
  const firma = await crypto.subtle.sign(ALGORITMO, llavePrivada, new TextEncoder().encode(texto));
  return bytesABase64(firma);
}

export async function verificarTexto(publicaBase64, texto, firmaBase64) {
  try {
    const llave = await crypto.subtle.importKey('spki', base64ABytes(publicaBase64), ALGORITMO, false, ['verify']);
    return await crypto.subtle.verify(ALGORITMO, llave, base64ABytes(firmaBase64), new TextEncoder().encode(texto));
  } catch {
    return false;
  }
}

// Mismos mensajes que netlify/lib/rsa.mjs
export const mensajeTitulo = (tituloId, hash) => `ESID|titulo|v1|${tituloId}|${hash}`;
export const mensajeReto = (retoId, retoBase64url) => `ESID|reto|v1|${retoId}|${retoBase64url}`;
