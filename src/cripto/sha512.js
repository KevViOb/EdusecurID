// SHA-512 en el navegador (verificación pública) y JSON canónico idéntico al del servidor
export async function sha512Hex(bytes) {
  const resumen = await crypto.subtle.digest('SHA-512', bytes);
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function jsonCanonico(valor) {
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(',')}]`;
  if (valor && typeof valor === 'object') {
    return `{${Object.keys(valor).sort().map((c) => `${JSON.stringify(c)}:${jsonCanonico(valor[c])}`).join(',')}}`;
  }
  return JSON.stringify(valor);
}

export const textoABytes = (texto) => new TextEncoder().encode(texto);
