// Formato propio .esid (reemplaza al .edwenc del profesor), plan §3.1:
// "ESID" (4) ‖ versión (1) ‖ id de clave (1) ‖ nonce (12) ‖ texto cifrado + etiqueta GCM (16). AAD = titulo_id.
import { ETIQUETAS, cifrarAesGcm, derivarClaveHija, descifrarAesGcm } from './hkdf.mjs';

const MAGIA = Buffer.from('ESID');
const VERSION = 1;
const ID_CLAVE_PDF = 1;
const LARGO_CABECERA = 4 + 1 + 1 + 12;

export const EXTENSION = '.esid';

export function empaquetarEsid(pdfBytes, tituloId, clave = derivarClaveHija(ETIQUETAS.pdf)) {
  const { nonce, cifrado } = cifrarAesGcm(clave, Buffer.from(pdfBytes), tituloId);
  return Buffer.concat([MAGIA, Buffer.from([VERSION, ID_CLAVE_PDF]), nonce, cifrado]);
}

export function abrirEsid(paquete, tituloId, clave = derivarClaveHija(ETIQUETAS.pdf)) {
  const datos = Buffer.from(paquete);
  if (datos.length < LARGO_CABECERA + 16 || !datos.subarray(0, 4).equals(MAGIA)) {
    throw new Error('El archivo no tiene formato .esid');
  }
  if (datos[4] !== VERSION || datos[5] !== ID_CLAVE_PDF) {
    throw new Error('Versión o clave .esid no soportada');
  }
  const nonce = datos.subarray(6, LARGO_CABECERA);
  return descifrarAesGcm(clave, nonce, datos.subarray(LARGO_CABECERA), tituloId);
}
