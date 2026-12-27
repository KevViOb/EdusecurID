// S2 · PIN de firma: PBKDF2-SHA-512 con 1.200.000 iteraciones → AES-256-GCM que cifra la llave privada.
// Todo ocurre en el navegador: el servidor nunca ve el PIN ni la privada en claro.
import { base64ABytes, bytesABase64 } from './codificacion.js';

export const ITERACIONES_PIN = 1200000;
const LARGO_SAL = 16;
const ALGORITMO_RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' };

export function pinValido(pin) {
  return /^\d{6,12}$/.test(pin);
}

async function derivarClavePin(pin, sal, iteraciones) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-512', salt: sal, iterations: iteraciones },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function cifrarPrivada(pkcs8, pin) {
  const sal = crypto.getRandomValues(new Uint8Array(LARGO_SAL));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const clave = await derivarClavePin(pin, sal, ITERACIONES_PIN);
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, clave, pkcs8);
  return {
    privada_cifrada: bytesABase64(cifrado), nonce_aes_gcm: bytesABase64(nonce),
    sal_pin: bytesABase64(sal), iteraciones_pin: ITERACIONES_PIN,
  };
}

// Un PIN incorrecto hace fallar la etiqueta GCM: no hay forma de usar la llave sin el PIN correcto
export async function descifrarPrivada(llave, pin) {
  const clave = await derivarClavePin(pin, base64ABytes(llave.sal_pin), llave.iteraciones_pin);
  let pkcs8;
  try {
    pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ABytes(llave.nonce_aes_gcm) }, clave,
      base64ABytes(llave.privada_cifrada));
  } catch {
    throw new Error('PIN incorrecto.');
  }
  return crypto.subtle.importKey('pkcs8', pkcs8, ALGORITMO_RSA, false, ['sign']);
}
