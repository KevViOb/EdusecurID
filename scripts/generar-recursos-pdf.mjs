// Empaqueta los recursos del PDF (fondo y fuentes TTF) en un módulo JS para que viajen
// dentro del paquete de la función crear-titulo sin depender de rutas del sistema de archivos.
// Uso: node scripts/generar-recursos-pdf.mjs   (después de scripts/generar_recursos_pdf.py)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CARPETA = 'recursos/pdf';
const SALIDA = 'netlify/lib/recursos-pdf.mjs';
const ARCHIVOS = {
  fondo: 'fondo.jpg',
  fraunces600: 'fraunces-latin-600-normal.ttf',
  sora600: 'sora-latin-600-normal.ttf',
  sora800: 'sora-latin-800-normal.ttf',
  jakarta400: 'plus-jakarta-sans-latin-400-normal.ttf',
  jakarta500: 'plus-jakarta-sans-latin-500-normal.ttf',
  jakarta700: 'plus-jakarta-sans-latin-700-normal.ttf',
  plex500: 'ibm-plex-sans-latin-500-normal.ttf',
  plex600: 'ibm-plex-sans-latin-600-normal.ttf',
};

let codigo = '// Archivo generado por scripts/generar-recursos-pdf.mjs. No editar a mano.\n';
codigo += 'export const RECURSOS_PDF = {\n';
for (const [clave, archivo] of Object.entries(ARCHIVOS)) {
  codigo += `  ${clave}: '${readFileSync(join(CARPETA, archivo)).toString('base64')}',\n`;
}
codigo += '};\n';
writeFileSync(SALIDA, codigo);
console.log(`Escrito ${SALIDA} (${(codigo.length / 1024).toFixed(0)} KB)`);
