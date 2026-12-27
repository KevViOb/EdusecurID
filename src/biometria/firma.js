// Firma: el trazo del lienzo se recorta, se lleva a una rejilla de 32 × 32 y se umbraliza a 1024 bits
// (misma lógica que signature_template_vector de firma.py del profesor)
const LADO = 32;
const MARGEN = 10;
const TINTA_MINIMA = 245;

export function caracteristicasFirma(lienzo) {
  const contexto = lienzo.getContext('2d', { willReadFrequently: true });
  const { width, height } = lienzo;
  const caja = cajaDelTrazo(contexto.getImageData(0, 0, width, height));
  if (!caja) throw new Error('Dibuje su firma antes de continuar.');

  const x0 = Math.max(0, caja.x0 - MARGEN), y0 = Math.max(0, caja.y0 - MARGEN);
  const x1 = Math.min(width, caja.x1 + MARGEN), y1 = Math.min(height, caja.y1 + MARGEN);
  const chico = document.createElement('canvas');
  chico.width = LADO;
  chico.height = LADO;
  const c2 = chico.getContext('2d', { willReadFrequently: true });
  c2.fillStyle = '#fff';
  c2.fillRect(0, 0, LADO, LADO);
  c2.imageSmoothingEnabled = true;
  c2.imageSmoothingQuality = 'high';
  c2.drawImage(lienzo, x0, y0, x1 - x0, y1 - y0, 0, 0, LADO, LADO);
  return umbralizar(c2.getImageData(0, 0, LADO, LADO).data);
}

function cajaDelTrazo(imagen) {
  const { data, width, height } = imagen;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4] <= TINTA_MINIMA) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

// Umbral = min(230, mediana + 20), igual que en firma.py
function umbralizar(rgba) {
  const grises = [];
  for (let i = 0; i < rgba.length; i += 4) grises.push(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
  const mediana = [...grises].sort((a, b) => a - b)[Math.floor(grises.length / 2)];
  const umbral = Math.min(230, mediana + 20);
  return grises.map((g) => (g < umbral ? 1 : 0));
}
