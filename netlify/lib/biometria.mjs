// Comparación biométrica en el servidor (T1). El navegador solo manda características;
// el puntaje se calcula aquí contra la plantilla descifrada, así no se puede falsificar desde la consola.

const LADO_REJILLA = 32;

export const DIMENSIONES = {
  firma: LADO_REJILLA * LADO_REJILLA,   // 1024 bits, como signature_template_vector(grid=32) de firma.py
  rostro: 128,                          // descriptor de @vladmandic/face-api
  voz: 30,                              // ver orden en src/biometria/voz.js
};

// Escala del rostro: con 1,2 el umbral de 50 % equivale a la distancia 0,6 que recomienda face-api.
// El plan dejaba 0,8 como valor inicial a calibrar en la etapa de biometría.
export const ESCALA_ROSTRO = 1.2;

// Voz: referencia y escala por dimensión para que ningún grupo domine el coseno.
// Orden: F0 media y desv. (Hz), centroide media y desv. (Hz), planitud media y desv., 12 MFCC medias, 12 MFCC desv.
const VOZ_REFERENCIA = [150, 30, 1800, 600, 0.25, 0.1, ...Array(12).fill(0), ...Array(12).fill(5)];
const VOZ_ESCALA = [60, 20, 800, 300, 0.15, 0.08, ...Array(12).fill(10), ...Array(12).fill(4)];

// Promedia las 3 capturas del registro en una sola plantilla
export function crearPlantilla(factor, capturas) {
  if (factor === 'firma') {
    // Voto de mayoría: un bit queda encendido si aparece en 2 de las 3 firmas
    return capturas[0].map((_, i) => (capturas.reduce((s, c) => s + c[i], 0) >= 2 ? 1 : 0));
  }
  return capturas[0].map((_, i) => capturas.reduce((s, c) => s + c[i], 0) / capturas.length);
}

// Devuelve el puntaje de 0 a 100 con dos decimales
export function compararCaracteristicas(factor, plantilla, captura) {
  let puntaje;
  if (factor === 'firma') puntaje = similitudFirma(plantilla, captura);
  else if (factor === 'rostro') puntaje = similitudRostro(plantilla, captura);
  else puntaje = similitudVoz(plantilla, captura);
  return Math.round(Math.min(100, Math.max(0, puntaje)) * 100) / 100;
}

// Jaccard con tolerancia de 1 celda: un trazo corrido un píxel cuenta como coincidencia
export function similitudFirma(a, b) {
  const dilatadaA = dilatar(a);
  const dilatadaB = dilatar(b);
  let coincidencias = 0;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === 1) { total++; if (dilatadaB[i] === 1) coincidencias++; }
    if (b[i] === 1) { total++; if (dilatadaA[i] === 1) coincidencias++; }
  }
  return total === 0 ? 0 : (coincidencias / total) * 100;
}

// Puntaje = max(0, 1 − d / escala) × 100, con d = distancia euclídea entre descriptores
export function similitudRostro(a, b) {
  let suma = 0;
  for (let i = 0; i < a.length; i++) suma += (a[i] - b[i]) ** 2;
  return Math.max(0, 1 - Math.sqrt(suma) / ESCALA_ROSTRO) * 100;
}

// Similitud del coseno sobre el vector normalizado (lógica de acoustic_similarity de VoiceSecure)
export function similitudVoz(a, b) {
  const x = normalizarVoz(a);
  const y = normalizarVoz(b);
  let punto = 0, normaX = 0, normaY = 0;
  for (let i = 0; i < x.length; i++) {
    punto += x[i] * y[i];
    normaX += x[i] ** 2;
    normaY += y[i] ** 2;
  }
  if (normaX === 0 || normaY === 0) return 0;
  return Math.max(0, punto / Math.sqrt(normaX * normaY)) * 100;
}

function normalizarVoz(v) {
  return v.map((valor, i) => (valor - VOZ_REFERENCIA[i]) / VOZ_ESCALA[i]);
}

function dilatar(bits) {
  const salida = new Array(bits.length).fill(0);
  for (let fila = 0; fila < LADO_REJILLA; fila++) {
    for (let col = 0; col < LADO_REJILLA; col++) {
      if (bits[fila * LADO_REJILLA + col] !== 1) continue;
      for (let df = -1; df <= 1; df++) {
        for (let dc = -1; dc <= 1; dc++) {
          const f = fila + df, c = col + dc;
          if (f >= 0 && f < LADO_REJILLA && c >= 0 && c < LADO_REJILLA) salida[f * LADO_REJILLA + c] = 1;
        }
      }
    }
  }
  return salida;
}
