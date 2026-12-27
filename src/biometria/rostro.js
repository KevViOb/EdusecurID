// Rostro: descriptor de 128 valores con @vladmandic/face-api (T8). La comparación la hace el servidor (T1).
import * as faceapi from '@vladmandic/face-api';

const RUTA_MODELOS = '/modelos-face';
let cargaModelos = null;

// Los modelos se cargan una sola vez por pestaña (≈ 7 MB)
export function cargarModelosRostro() {
  if (!cargaModelos) {
    cargaModelos = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(RUTA_MODELOS),
      faceapi.nets.faceLandmark68Net.loadFromUri(RUTA_MODELOS),
      faceapi.nets.faceRecognitionNet.loadFromUri(RUTA_MODELOS),
    ]).catch((error) => {
      cargaModelos = null;
      throw error;
    });
  }
  return cargaModelos;
}

export async function caracteristicasRostro(video) {
  await cargarModelosRostro();
  const opciones = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 });
  const deteccion = await faceapi.detectSingleFace(video, opciones).withFaceLandmarks().withFaceDescriptor();
  if (!deteccion) {
    const error = new Error('No se detectó un rostro. Mire a la cámara con buena luz.');
    error.sinRostro = true;
    throw error;
  }
  return Array.from(deteccion.descriptor, (v) => Math.round(v * 1e6) / 1e6);
}
