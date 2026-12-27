// Pruebas unitarias de la criptografía del servidor y su compatibilidad con la del navegador
import { describe, expect, it, beforeAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { crearCredencial, derivarContrasena, hashesIguales, revisarPolitica, generarTemporal, ITERACIONES } from '../../netlify/lib/pbkdf2.mjs';
import { derivarClaveHija, ETIQUETAS, cifrarAesGcm, descifrarAesGcm } from '../../netlify/lib/hkdf.mjs';
import { empaquetarEsid, abrirEsid } from '../../netlify/lib/esid.mjs';
import { verificarFirma, mensajeTitulo, cargarLlavePublica } from '../../netlify/lib/rsa.mjs';
import { jsonCanonico as canonicoServidor } from '../../netlify/lib/json-canonico.mjs';
import { generarParRsa, firmarTexto } from '../../src/cripto/rsa.js';
import { jsonCanonico as canonicoNavegador } from '../../src/cripto/sha512.js';

beforeAll(() => {
  process.env.ESID_CLAVE_MAESTRA = randomBytes(128).toString('hex');
});

describe('PBKDF2 (S1)', () => {
  it('usa 1.200.000 iteraciones y verifica la contraseña correcta', async () => {
    const { sal, hash, iteraciones } = await crearCredencial('Correcta#2026x');
    expect(iteraciones).toBe(1200000);
    expect(ITERACIONES).toBeGreaterThanOrEqual(1200000);
    expect(hashesIguales(await derivarContrasena('Correcta#2026x', sal), hash)).toBe(true);
  });

  it('rechaza una contraseña con un solo carácter distinto', async () => {
    const { sal, hash } = await crearCredencial('Correcta#2026x');
    expect(hashesIguales(await derivarContrasena('Correcta#2026y', sal), hash)).toBe(false);
  });

  it('política: lista lo que falta y la temporal siempre la cumple', () => {
    expect(revisarPolitica('corta')).toContain('al menos 12 caracteres');
    expect(revisarPolitica('SinSimbolos2026')).toEqual(['un símbolo']);
    for (let i = 0; i < 50; i++) expect(revisarPolitica(generarTemporal())).toEqual([]);
  });
});

describe('Clave maestra 1024 + HKDF-SHA-512 + AES-256-GCM', () => {
  it('cada etiqueta da una clave distinta de 32 bytes', () => {
    const a = derivarClaveHija(ETIQUETAS.plantillas);
    const b = derivarClaveHija(ETIQUETAS.pdf);
    expect(a).toHaveLength(32);
    expect(a.equals(b)).toBe(false);
  });

  it('falla si cambia el AAD (plantilla movida a otro usuario)', () => {
    const clave = derivarClaveHija(ETIQUETAS.plantillas);
    const { nonce, cifrado } = cifrarAesGcm(clave, Buffer.from('plantilla'), 'usuario-a|firma');
    expect(() => descifrarAesGcm(clave, nonce, cifrado, 'usuario-b|firma')).toThrow();
  });

  it('rechaza una clave maestra que no sea de 1024 bits', () => {
    process.env.ESID_CLAVE_MAESTRA = 'ab'.repeat(32);
    expect(() => derivarClaveHija(ETIQUETAS.pdf)).toThrow(/1024 bits/);
    process.env.ESID_CLAVE_MAESTRA = randomBytes(128).toString('hex');
  });
});

describe('Formato .esid', () => {
  it('ida y vuelta con cabecera ESID', () => {
    const pdf = Buffer.from('%PDF-1.7 contenido');
    const paquete = empaquetarEsid(pdf, 'titulo-1');
    expect(paquete.subarray(0, 4).toString()).toBe('ESID');
    expect(paquete[4]).toBe(1);
    expect(abrirEsid(paquete, 'titulo-1').equals(pdf)).toBe(true);
  });

  it('un byte alterado o otro titulo_id hacen fallar la apertura', () => {
    const paquete = empaquetarEsid(Buffer.from('%PDF-1.7 contenido'), 'titulo-1');
    const alterado = Buffer.from(paquete);
    alterado[alterado.length - 20] ^= 1;
    expect(() => abrirEsid(alterado, 'titulo-1')).toThrow();
    expect(() => abrirEsid(paquete, 'titulo-2')).toThrow();
    expect(() => abrirEsid(Buffer.from('NOPE1234567890123456789012345678901234'), 'titulo-1')).toThrow(/formato/);
  });
});

describe('RSA 1024 PKCS#1 v1.5 + SHA-512 (T3)', () => {
  it('una firma hecha con WebCrypto (navegador) se verifica en Node; 128 bytes', async () => {
    const par = await generarParRsa();
    const mensaje = mensajeTitulo('t-1', 'a'.repeat(128));
    const firma = await firmarTexto(par.privada, mensaje);
    expect(Buffer.from(firma, 'base64')).toHaveLength(128);
    expect(verificarFirma(par.publicaBase64, mensaje, firma)).toBe(true);
    expect(verificarFirma(par.publicaBase64, mensajeTitulo('t-1', 'b'.repeat(128)), firma)).toBe(false);
    expect(cargarLlavePublica(par.publicaBase64).asymmetricKeyDetails.modulusLength).toBe(1024);
  });

  it('PKCS#1 v1.5 es determinista: misma llave y mensaje dan la misma firma', async () => {
    const par = await generarParRsa();
    expect(await firmarTexto(par.privada, 'x')).toBe(await firmarTexto(par.privada, 'x'));
  });
});

describe('JSON canónico', () => {
  it('servidor y navegador producen el mismo texto con claves ordenadas', () => {
    const valor = { z: 1, a: { c: [3, { y: 'ñ', b: null }], a: 'Título' } };
    expect(canonicoServidor(valor)).toBe(canonicoNavegador(valor));
    expect(canonicoServidor(valor)).toBe('{"a":{"a":"Título","c":[3,{"b":null,"y":"ñ"}]},"z":1}');
  });
});
