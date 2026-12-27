// Pruebas de la comparación biométrica del servidor (T1) y del PDF determinista (T2)
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { crearPlantilla, compararCaracteristicas, similitudFirma, similitudRostro } from '../../netlify/lib/biometria.mjs';
import { generarPdfTitulo, formatearFecha } from '../../netlify/lib/pdf.mjs';

const firma = Array.from({ length: 1024 }, (_, i) => (Math.floor(i / 32) === 10 && i % 32 > 3 && i % 32 < 28 ? 1 : 0));

describe('Firma (rejilla 32 × 32, Jaccard con tolerancia)', () => {
  it('la misma firma da 100 y un trazo corrido 1 celda también coincide', () => {
    expect(similitudFirma(firma, firma)).toBe(100);
    const corrida = [...firma.slice(32), ...Array(32).fill(0)];
    expect(similitudFirma(firma, corrida)).toBe(100);
  });

  it('una firma vacía o muy distinta queda por debajo del umbral de 35', () => {
    expect(similitudFirma(firma, Array(1024).fill(0))).toBe(0);
    const otra = Array.from({ length: 1024 }, (_, i) => (i % 32 === 20 ? 1 : 0));
    expect(compararCaracteristicas('firma', firma, otra)).toBeLessThan(35);
  });

  it('la plantilla es el voto de mayoría de las 3 capturas', () => {
    expect(crearPlantilla('firma', [[1, 0, 1], [1, 1, 0], [0, 0, 1]])).toEqual([1, 0, 1]);
  });
});

describe('Rostro (distancia euclídea)', () => {
  it('distancia 0 da 100 y distancia 0,6 da 50', () => {
    const a = Array(128).fill(0);
    expect(similitudRostro(a, a)).toBe(100);
    const b = [0.6, ...Array(127).fill(0)];
    expect(Math.round(similitudRostro(a, b))).toBe(50);
  });
});

describe('PDF del título', () => {
  const datos = {
    estudiante: 'Persona Ficticia de Prueba', grado: 'TÍTULO PROFESIONAL', nombre_titulo: ['ESPECIALISTA EN PRUEBAS'],
    competencias: 'Calidad · Seguridad', fecha_emision: '2026-12-15', numero: 'ESID-2026-000001',
    firmantes: { profesor: { nombre: 'Profesor Ficticio', cargo: 'Profesor' }, director: { nombre: 'Director Ficticio', cargo: 'Director' } },
    url_verificacion: 'https://ejemplo.test/verificar/AAAAAAAAAAAAAAAAAAAAAA', codigo_qr: 'AAAAAAAAAAAAAAAAAAAAAA', hash_contenido: 'c'.repeat(128),
  };

  it('es determinista: los mismos datos dan el mismo SHA-512', async () => {
    const a = await generarPdfTitulo(datos);
    const b = await generarPdfTitulo(datos);
    const h = (x) => createHash('sha512').update(x).digest('hex');
    expect(Buffer.from(a.slice(0, 5)).toString()).toBe('%PDF-');
    expect(h(a)).toBe(h(b));
  });

  it('formatea la fecha en español', () => {
    expect(formatearFecha('2026-12-15')).toBe('15 de diciembre de 2026');
  });
});
