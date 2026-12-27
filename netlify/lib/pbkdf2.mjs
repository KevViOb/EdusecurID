// S1 · Contraseña: PBKDF2-SHA-512 con 1.200.000 iteraciones (requisito del profesor)
import { pbkdf2, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const pbkdf2Async = promisify(pbkdf2);

export const ITERACIONES = 1200000;
export const LARGO_HASH = 64;
export const LARGO_SAL = 16;
const MAYUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MINUSCULAS = 'abcdefghijkmnopqrstuvwxyz';
const DIGITOS = '23456789';
const SIMBOLOS = '#$%&*+-=?@';

// Versión asíncrona para no bloquear el hilo de la función mientras deriva
export async function derivarContrasena(contrasena, sal, iteraciones = ITERACIONES) {
  return pbkdf2Async(contrasena.normalize('NFC'), sal, iteraciones, LARGO_HASH, 'sha512');
}

export async function crearCredencial(contrasena) {
  const sal = randomBytes(LARGO_SAL);
  const hash = await derivarContrasena(contrasena, sal);
  return { sal, hash, iteraciones: ITERACIONES };
}

// Comparación en tiempo constante para no filtrar cuántos bytes coinciden
export function hashesIguales(a, b) {
  return a.length === b.length && timingSafeEqual(a, b);
}

// Política: ≥ 12 caracteres, mayúscula, minúscula, número y símbolo. Devuelve lo que falta.
export function revisarPolitica(contrasena) {
  const faltas = [];
  if (contrasena.length < 12) faltas.push('al menos 12 caracteres');
  if (!/[A-ZÁÉÍÓÚÑ]/.test(contrasena)) faltas.push('una mayúscula');
  if (!/[a-záéíóúñ]/.test(contrasena)) faltas.push('una minúscula');
  if (!/[0-9]/.test(contrasena)) faltas.push('un número');
  if (!/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(contrasena)) faltas.push('un símbolo');
  return faltas;
}

// Contraseña temporal de 14 caracteres que ya cumple la política
export function generarTemporal() {
  const grupos = [MAYUSCULAS, MINUSCULAS, DIGITOS, SIMBOLOS];
  const todos = grupos.join('');
  const letras = grupos.map((g) => g[randomInt(g.length)]);
  while (letras.length < 14) letras.push(todos[randomInt(todos.length)]);
  for (let i = letras.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [letras[i], letras[j]] = [letras[j], letras[i]];
  }
  return letras.join('');
}
