// Verificación RSA en el servidor (T3): RSASSA-PKCS1-v1_5 con SHA-512 y llaves de 1024 bits.
// Las firmas se hacen en el navegador; aquí solo se verifican con la llave pública.
import { constants, createPublicKey, verify } from 'node:crypto';

export function mensajeTitulo(tituloId, hashSha512) {
  return `ESID|titulo|v1|${tituloId}|${hashSha512}`;
}

export function mensajeReto(retoId, retoBytes) {
  return `ESID|reto|v1|${retoId}|${Buffer.from(retoBytes).toString('base64url')}`;
}

// Carga la SPKI en base64 y exige exactamente 1024 bits
export function cargarLlavePublica(spkiBase64) {
  const llave = createPublicKey({ key: Buffer.from(spkiBase64, 'base64'), format: 'der', type: 'spki' });
  const detalles = llave.asymmetricKeyDetails;
  if (llave.asymmetricKeyType !== 'rsa' || detalles?.modulusLength !== 1024) {
    throw new Error('La llave pública no es RSA de 1024 bits');
  }
  return llave;
}

export function verificarFirma(spkiBase64, mensaje, firmaBase64) {
  try {
    const llave = cargarLlavePublica(spkiBase64);
    return verify('sha512', Buffer.from(mensaje, 'utf8'),
      { key: llave, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(firmaBase64, 'base64'));
  } catch {
    return false;
  }
}
