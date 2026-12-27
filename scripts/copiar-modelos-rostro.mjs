// Copia a public/modelos-face solo los 3 modelos que usa la app (detector chico, 68 puntos y reconocimiento)
import { copyFileSync, mkdirSync } from 'node:fs';

const ORIGEN = 'node_modules/@vladmandic/face-api/model';
const DESTINO = 'public/modelos-face';
const MODELOS = ['tiny_face_detector_model', 'face_landmark_68_model', 'face_recognition_model'];

mkdirSync(DESTINO, { recursive: true });
for (const modelo of MODELOS) {
  for (const extension of ['-weights_manifest.json', '.bin']) {
    copyFileSync(`${ORIGEN}/${modelo}${extension}`, `${DESTINO}/${modelo}${extension}`);
  }
}
console.log(`Modelos de rostro copiados a ${DESTINO}`);
