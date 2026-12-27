// Conversión entre bytes, base64, base64url y el formato \x… con que PostgREST entrega los bytea
export function bytesABase64(bytes) {
  let binario = '';
  new Uint8Array(bytes).forEach((b) => { binario += String.fromCharCode(b); });
  return btoa(binario);
}

export function base64ABytes(texto) {
  const binario = atob(texto);
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

export function base64urlABytes(texto) {
  const normal = texto.replace(/-/g, '+').replace(/_/g, '/');
  return base64ABytes(normal + '='.repeat((4 - (normal.length % 4)) % 4));
}

export function byteaABase64(valor) {
  const hex = valor.startsWith('\\x') ? valor.slice(2) : valor;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return bytesABase64(bytes);
}
