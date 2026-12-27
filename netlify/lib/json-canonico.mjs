// JSON canónico (claves ordenadas, sin espacios): el mismo texto en el servidor y en el navegador,
// para que el SHA-512 del contenido impreso en el PDF se pueda recalcular en la página pública.
export function jsonCanonico(valor) {
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(',')}]`;
  if (valor && typeof valor === 'object') {
    const claves = Object.keys(valor).sort();
    return `{${claves.map((c) => `${JSON.stringify(c)}:${jsonCanonico(valor[c])}`).join(',')}}`;
  }
  return JSON.stringify(valor);
}
