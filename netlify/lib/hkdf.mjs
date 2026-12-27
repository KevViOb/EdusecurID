// Clave maestra de 1024 bits (como QuantumFileSecure1024.py) y claves hijas con HKDF-SHA-512 (D2)
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { leerVariable } from './entorno.mjs';

export const ETIQUETAS = {
  plantillas: 'esid/plantillas/v1',
  pdf: 'esid/pdf/v1',
  datos: 'esid/datos/v1',
};
const SAL_HKDF = Buffer.from('EduSecurID|HKDF|v1');
const BYTES_CLAVE_MAESTRA = 128;

// ESID_CLAVE_MAESTRA llega en hexadecimal (256 caracteres = 1024 bits)
export function leerClaveMaestra() {
  const hex = leerVariable('ESID_CLAVE_MAESTRA').trim();
  if (!/^[0-9a-fA-F]{256}$/.test(hex)) {
    throw new Error('ESID_CLAVE_MAESTRA debe tener 256 caracteres hexadecimales (1024 bits)');
  }
  return Buffer.from(hex, 'hex');
}

export function derivarClaveHija(etiqueta, claveMaestra = leerClaveMaestra()) {
  if (claveMaestra.length !== BYTES_CLAVE_MAESTRA) throw new Error('Clave maestra de largo inválido');
  return Buffer.from(hkdfSync('sha512', claveMaestra, SAL_HKDF, etiqueta, 32));
}

// AES-256-GCM: devuelve nonce de 12 bytes y texto cifrado con la etiqueta de 16 bytes al final
export function cifrarAesGcm(clave, datos, aad) {
  const nonce = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', clave, nonce);
  if (aad) cifrador.setAAD(Buffer.from(aad));
  const cifrado = Buffer.concat([cifrador.update(datos), cifrador.final(), cifrador.getAuthTag()]);
  return { nonce, cifrado };
}

// Si alguien alteró un solo byte (o el AAD no coincide), la etiqueta falla y se lanza error
export function descifrarAesGcm(clave, nonce, cifradoConEtiqueta, aad) {
  const etiqueta = cifradoConEtiqueta.subarray(cifradoConEtiqueta.length - 16);
  const cuerpo = cifradoConEtiqueta.subarray(0, cifradoConEtiqueta.length - 16);
  const descifrador = createDecipheriv('aes-256-gcm', clave, nonce);
  if (aad) descifrador.setAAD(Buffer.from(aad));
  descifrador.setAuthTag(etiqueta);
  return Buffer.concat([descifrador.update(cuerpo), descifrador.final()]);
}
