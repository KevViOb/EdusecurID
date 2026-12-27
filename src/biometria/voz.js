// Voz por tonalidad y timbre, sin depender de las palabras (D1): Meyda (MFCC, centroide, planitud) + F0.
// Vector de 30 valores en este orden (el servidor usa el mismo, netlify/lib/biometria.mjs):
// F0 media, F0 desv., centroide media (Hz), centroide desv., planitud media, planitud desv.,
// MFCC 1–12 medias y MFCC 1–12 desviaciones (el MFCC 0 se descarta porque solo mide volumen).
import Meyda from 'meyda';

export const SEGUNDOS_GRABACION = 3;
const TAMANO_VENTANA = 1024;
const SALTO = 512;
const RMS_OBJETIVO = 0.1;
const RMS_SILENCIO = 0.02;
const F0_MINIMA = 70;
const F0_MAXIMA = 400;

export async function grabarAudio(segundos = SEGUNDOS_GRABACION) {
  const flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  try {
    const grabador = new MediaRecorder(flujo);
    const trozos = [];
    grabador.ondataavailable = (e) => trozos.push(e.data);
    const fin = new Promise((resolver) => { grabador.onstop = resolver; });
    grabador.start();
    await new Promise((r) => setTimeout(r, segundos * 1000));
    grabador.stop();
    await fin;
    const contexto = new AudioContext();
    const audio = await contexto.decodeAudioData(await new Blob(trozos).arrayBuffer());
    await contexto.close();
    return { muestras: audio.getChannelData(0), frecuencia: audio.sampleRate };
  } finally {
    flujo.getTracks().forEach((pista) => pista.stop());
  }
}

export function caracteristicasVoz({ muestras, frecuencia }) {
  const senal = normalizarVolumen(muestras);
  Meyda.bufferSize = TAMANO_VENTANA;
  Meyda.sampleRate = frecuencia;
  Meyda.numberOfMFCCCoefficients = 13;

  const f0s = [], centroides = [], planitudes = [], mfccs = [];
  for (let inicio = 0; inicio + TAMANO_VENTANA <= senal.length; inicio += SALTO) {
    const ventana = senal.slice(inicio, inicio + TAMANO_VENTANA);
    const rasgos = Meyda.extract(['rms', 'mfcc', 'spectralCentroid', 'spectralFlatness'], ventana);
    if (!rasgos || rasgos.rms < RMS_SILENCIO) continue;
    centroides.push((rasgos.spectralCentroid * frecuencia) / TAMANO_VENTANA);
    planitudes.push(rasgos.spectralFlatness);
    mfccs.push(rasgos.mfcc.slice(1, 13));
    const f0 = estimarF0(ventana, frecuencia);
    if (f0) f0s.push(f0);
  }
  if (mfccs.length < 15 || f0s.length < 5) throw new Error('Casi no se escuchó voz. Hable de forma continua durante los 3 segundos.');

  const columnas = (i) => mfccs.map((m) => m[i]);
  const medias = Array.from({ length: 12 }, (_, i) => media(columnas(i)));
  const desviaciones = Array.from({ length: 12 }, (_, i) => desviacion(columnas(i)));
  const vector = [media(f0s), desviacion(f0s), media(centroides), desviacion(centroides),
    media(planitudes), desviacion(planitudes), ...medias, ...desviaciones];
  return vector.map((v) => (Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : 0));
}

function normalizarVolumen(muestras) {
  const rms = Math.sqrt(muestras.reduce((s, x) => s + x * x, 0) / muestras.length) || 1;
  const factor = RMS_OBJETIVO / rms;
  return muestras.map((x) => Math.max(-1, Math.min(1, x * factor)));
}

// Autocorrelación en la banda de la voz humana; null si la ventana no es sonora
function estimarF0(ventana, frecuencia) {
  const minimo = Math.floor(frecuencia / F0_MAXIMA);
  const maximo = Math.floor(frecuencia / F0_MINIMA);
  let mejorRetardo = -1, mejorValor = 0;
  let energia = 0;
  for (let i = 0; i < ventana.length; i++) energia += ventana[i] * ventana[i];
  for (let retardo = minimo; retardo <= maximo && retardo < ventana.length; retardo++) {
    let suma = 0;
    for (let i = 0; i + retardo < ventana.length; i++) suma += ventana[i] * ventana[i + retardo];
    if (suma > mejorValor) { mejorValor = suma; mejorRetardo = retardo; }
  }
  return mejorRetardo > 0 && mejorValor / energia > 0.3 ? frecuencia / mejorRetardo : null;
}

const media = (lista) => lista.reduce((s, x) => s + x, 0) / lista.length;
const desviacion = (lista) => {
  const m = media(lista);
  return Math.sqrt(lista.reduce((s, x) => s + (x - m) ** 2, 0) / lista.length);
};
