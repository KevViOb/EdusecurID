// Prueba de integración del flujo completo de la demo contra un Supabase local (supabase start).
// Llama a las funciones de Netlify como lo haría Netlify (Request → Response) y usa el mismo código
// criptográfico del navegador (src/cripto) con la WebCrypto de Node.
// Uso: scripts/probar-integracion-local.sh
import { describe, expect, it, beforeAll } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { crearClienteAdmin } from '../../netlify/lib/supabase-admin.mjs';
import { crearUsuarioDemo, completarPlantilla } from '../../scripts/sembrar-demo.mjs';
import { generarParRsa, firmarTexto, verificarTexto, mensajeTitulo, mensajeReto } from '../../src/cripto/rsa.js';
import { cifrarPrivada, descifrarPrivada } from '../../src/cripto/pin.js';
import { byteaABase64 } from '../../src/cripto/codificacion.js';
import { jsonCanonico, sha512Hex } from '../../src/cripto/sha512.js';

import login from '../../netlify/functions/login.mjs';
import loginVoz from '../../netlify/functions/login-voz.mjs';
import cambiarContrasena from '../../netlify/functions/cambiar-contrasena.mjs';
import registrarFactor from '../../netlify/functions/registrar-factor.mjs';
import crearTitulo from '../../netlify/functions/crear-titulo.mjs';
import aprobarTitulo from '../../netlify/functions/aprobar-titulo.mjs';
import descargarTitulo from '../../netlify/functions/descargar-titulo.mjs';
import verificar from '../../netlify/functions/verificar.mjs';
import crearUsuario from '../../netlify/functions/admin-crear-usuario.mjs';
import recuperar from '../../netlify/functions/admin-recuperar-contrasena.mjs';
import desbloquear from '../../netlify/functions/admin-desbloquear.mjs';
import ajustarUmbral from '../../netlify/functions/admin-ajustar-umbral.mjs';
import revocar from '../../netlify/functions/admin-revocar-titulo.mjs';
import verificarBitacora from '../../netlify/functions/admin-verificar-bitacora.mjs';

const BASE = 'http://localhost:8888';
const sufijo = randomBytes(4).toString('hex');
const CLAVES = { auditor: 'Auditor#Demo2026', profesor: 'Profesor#Demo2026', director: 'Director#Demo2026' };
const PIN = '246810';

// Características sintéticas: la «misma persona» es la base con un poco de ruido
const azar = (n, escala) => Array.from({ length: n }, () => (Math.random() * 2 - 1) * escala);
const ruido = (v, e) => v.map((x) => Math.round((x + (Math.random() * 2 - 1) * e) * 1e4) / 1e4);
// Ruido relativo del 5 %: dos grabaciones de la misma voz
const ruidoVoz = (v) => v.map((x) => Math.round(x * (1 + (Math.random() * 2 - 1) * 0.05) * 1e4) / 1e4);
const vozBase = [140, 25, 1700, 500, 0.2, 0.08, ...azar(12, 15), ...azar(12, 3).map((x) => x + 6)];
const rostroBase = azar(128, 0.15);
const firmaBase = Array.from({ length: 1024 }, (_, i) => ((i % 32) > 4 && (i % 32) < 28 && Math.floor(i / 32) % 7 === 3 ? 1 : 0));

async function llamar(funcion, ruta, { metodo = 'POST', cuerpo, token } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const respuesta = await funcion(new Request(`${BASE}${ruta}`, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined }));
  const tipo = respuesta.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await respuesta.json() : respuesta.status === 204 ? null : new Uint8Array(await respuesta.arrayBuffer());
  return { estado: respuesta.status, datos };
}

async function registrar(token, factor, capturas) {
  const par = await generarParRsa();
  const cifrada = await cifrarPrivada(par.pkcs8, PIN);
  const r = await llamar(registrarFactor, '/api/registrar-factor', { token, cuerpo: { factor, capturas, llave_publica: par.publicaBase64, ...cifrada } });
  return { ...r, cifrada, privada: par.privada };
}

const admin = crearClienteAdmin();
const ids = {};
const tokens = {};
const llaves = {};
let titulo;

describe('Flujo completo de la demo', () => {
  beforeAll(async () => {
    for (const rol of ['auditor', 'profesor', 'director']) {
      ({ usuarioId: ids[rol] } = await crearUsuarioDemo(admin, { rol, correo: `${rol}.${sufijo}@prueba.test`, nombre: `${rol} ${sufijo}`, clave: CLAVES[rol] }));
    }
    await completarPlantilla(admin, `Profesor ${sufijo}`, `Director ${sufijo}`);
  }, 60000);

  it('login: contraseña incorrecta da el mismo 401 que un correo inexistente', async () => {
    const a = await llamar(login, '/api/login', { cuerpo: { correo: `auditor.${sufijo}@prueba.test`, contrasena: 'MalaClave#2026' } });
    const b = await llamar(login, '/api/login', { cuerpo: { correo: `nadie.${sufijo}@prueba.test`, contrasena: 'MalaClave#2026' } });
    expect(a.estado).toBe(401);
    expect(b.estado).toBe(401);
    expect(a.datos.error.mensaje).toBe(b.datos.error.mensaje);
  }, 30000);

  it('auditor sin voz entra solo con contraseña y registra su voz (deficiencia 12)', async () => {
    const r = await llamar(login, '/api/login', { cuerpo: { correo: `auditor.${sufijo}@prueba.test`, contrasena: CLAVES.auditor } });
    expect(r.estado).toBe(200);
    expect(r.datos.estado).toBe('ok');
    expect(r.datos.requiere_registro).toBe(true);
    tokens.auditor = r.datos.sesion.access_token;
    const reg = await registrar(tokens.auditor, 'voz', [ruidoVoz(vozBase), ruidoVoz(vozBase), ruidoVoz(vozBase)]);
    expect(reg.estado).toBe(201);
    const otra = await registrar(tokens.auditor, 'voz', [vozBase, vozBase, vozBase]);
    expect(otra.estado).toBe(409);
  }, 60000);

  it('auditor: contraseña → voz → firma RSA del reto; el reto no se puede reutilizar', async () => {
    const r = await llamar(login, '/api/login', { cuerpo: { correo: `auditor.${sufijo}@prueba.test`, contrasena: CLAVES.auditor } });
    expect(r.datos.estado).toBe('requiere_voz');
    const privada = await descifrarPrivada(r.datos.llave, PIN);
    await expect(descifrarPrivada(r.datos.llave, '000000')).rejects.toThrow('PIN incorrecto');
    const firma = await firmarTexto(privada, mensajeReto(r.datos.reto_id, r.datos.reto));
    const cuerpo = { presesion: r.datos.presesion, reto_id: r.datos.reto_id, caracteristicas: ruidoVoz(vozBase), firma_rsa: firma };

    // Otra persona: voz más aguda, otro timbre y MFCC con signo opuesto
    const otraVoz = vozBase.map((x, i) => (i < 6 ? x * 1.6 : -x));
    const mala = await llamar(loginVoz, '/api/login-voz', { cuerpo: { ...cuerpo, caracteristicas: otraVoz } });
    expect(mala.estado).toBe(401);
    expect(mala.datos.error.codigo).toBe('VOZ_NO_COINCIDE');

    const buena = await llamar(loginVoz, '/api/login-voz', { cuerpo });
    expect(buena.estado).toBe(200);
    expect(buena.datos.puntaje).toBeGreaterThanOrEqual(40);
    tokens.auditor = buena.datos.sesion.access_token;

    const repetida = await llamar(loginVoz, '/api/login-voz', { cuerpo });
    expect(repetida.estado).toBe(401);
    expect(repetida.datos.error.codigo).toBe('RETO_VENCIDO');
  }, 60000);

  it('auditor crea al estudiante; la temporal obliga el cambio y la política se aplica', async () => {
    const r = await llamar(crearUsuario, '/api/admin-crear-usuario', { token: tokens.auditor,
      cuerpo: { nombre_completo: `Evaluador ${sufijo}`, correo: `evaluador.${sufijo}@prueba.test`, rol: 'estudiante', cedula: '1-1111-1111' } });
    expect(r.estado).toBe(201);
    ids.estudiante = r.datos.usuario_id;
    const temporal = r.datos.contrasena_temporal;

    const l1 = await llamar(login, '/api/login', { cuerpo: { correo: `evaluador.${sufijo}@prueba.test`, contrasena: temporal } });
    expect(l1.datos.estado).toBe('cambiar_contrasena');
    const debil = await llamar(cambiarContrasena, '/api/cambiar-contrasena', { cuerpo: { presesion: l1.datos.presesion, actual: temporal, nueva: 'solominusculas' } });
    expect(debil.estado).toBe(422);
    const ok = await llamar(cambiarContrasena, '/api/cambiar-contrasena', { cuerpo: { presesion: l1.datos.presesion, actual: temporal, nueva: 'Evaluador#2026!' } });
    expect(ok.estado).toBe(204);
    const l2 = await llamar(login, '/api/login', { cuerpo: { correo: `evaluador.${sufijo}@prueba.test`, contrasena: 'Evaluador#2026!' } });
    expect(l2.datos.estado).toBe('ok');
    tokens.estudiante = l2.datos.sesion.access_token;
  }, 60000);

  it('el estudiante no puede escribir ni leer la bitácora con la llave publicable (RLS)', async () => {
    const cliente = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${tokens.estudiante}` } } });
    const { data: bitacora } = await cliente.from('bitacora').select('evento_id');
    expect(bitacora ?? []).toHaveLength(0);
    const { error } = await cliente.from('perfiles').update({ rol: 'auditor' }).eq('usuario_id', ids.estudiante);
    expect(error).not.toBeNull();
    const { data: perfil } = await cliente.from('perfiles').select('rol').eq('usuario_id', ids.estudiante).single();
    expect(perfil.rol).toBe('estudiante');
  });

  it('una sesión obtenida directo de Supabase Auth (sin /api/login) no sirve para nada', async () => {
    const cliente = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    const l = await llamar(login, '/api/login', { cuerpo: { correo: `evaluador.${sufijo}@prueba.test`, contrasena: 'Evaluador#2026!' } });
    await cliente.auth.setSession(l.datos.sesion);
    const { error: errorCambio } = await cliente.auth.updateUser({ password: 'AtajoDirecto#2026' });
    expect(errorCambio).toBeNull();
    const directo = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    const { data: entrada } = await directo.auth.signInWithPassword({ email: `evaluador.${sufijo}@prueba.test`, password: 'AtajoDirecto#2026' });
    expect(entrada.session).not.toBeNull();
    const { data: perfiles } = await directo.from('perfiles').select('usuario_id');
    expect(perfiles).toHaveLength(0);
    const funcion = await llamar(descargarTitulo, `/api/descargar-titulo?titulo_id=${ids.estudiante}`, { metodo: 'GET', token: entrada.session.access_token });
    expect(funcion.estado).toBe(401);
    // Supabase cierra las otras sesiones al cambiar su contraseña interna: se entra de nuevo por /api/login
    const nuevo = await llamar(login, '/api/login', { cuerpo: { correo: `evaluador.${sufijo}@prueba.test`, contrasena: 'Evaluador#2026!' } });
    tokens.estudiante = nuevo.datos.sesion.access_token;
  }, 30000);

  it('profesor y director registran firma y rostro con su PIN y RSA 1024', async () => {
    for (const [rol, factor, base, e] of [['profesor', 'firma', firmaBase, 0], ['director', 'rostro', rostroBase, 0.02]]) {
      const l = await llamar(login, '/api/login', { cuerpo: { correo: `${rol}.${sufijo}@prueba.test`, contrasena: CLAVES[rol] } });
      expect(l.datos.requiere_registro).toBe(true);
      tokens[rol] = l.datos.sesion.access_token;
      const capturas = factor === 'firma' ? [base, base, base] : [ruido(base, e), ruido(base, e), ruido(base, e)];
      const reg = await registrar(tokens[rol], factor, capturas);
      expect(reg.estado).toBe(201);
      llaves[rol] = { id: reg.datos.llave_rsa_id, privada: reg.privada };
    }
  }, 60000);

  it('director crea el título: PDF + QR + .esid; un segundo intento es 409', async () => {
    const { data: plantilla } = await admin.from('plantillas_titulo').select('plantilla_titulo_id').limit(1).single();
    const cuerpo = { usuario_id: ids.estudiante, plantilla_titulo_id: plantilla.plantilla_titulo_id, fecha_emision: '2026-12-15' };
    const r = await llamar(crearTitulo, '/api/crear-titulo', { token: tokens.director, cuerpo });
    expect(r.estado).toBe(201);
    expect(r.datos.hash_sha512).toMatch(/^[0-9a-f]{128}$/);
    titulo = r.datos;
    const doble = await llamar(crearTitulo, '/api/crear-titulo', { token: tokens.director, cuerpo });
    expect(doble.estado).toBe(409);
    const prof = await llamar(crearTitulo, '/api/crear-titulo', { token: tokens.profesor, cuerpo });
    expect(prof.estado).toBe(403);
  }, 60000);

  it('el director no puede aprobar antes que el profesor (409)', async () => {
    const firma = await firmarTexto(llaves.director.privada, mensajeTitulo(titulo.titulo_id, titulo.hash_sha512));
    const r = await llamar(aprobarTitulo, '/api/aprobar-titulo', { token: tokens.director,
      cuerpo: { titulo_id: titulo.titulo_id, version: 1, llave_rsa_id: llaves.director.id, firma_rsa: firma, caracteristicas: ruido(rostroBase, 0.02) } });
    expect(r.estado).toBe(409);
  }, 30000);

  it('profesor: 2 firmas malas habilitan la contingencia; la doble aprobación da 409', async () => {
    const firma = await firmarTexto(llaves.profesor.privada, mensajeTitulo(titulo.titulo_id, titulo.hash_sha512));
    const base = { titulo_id: titulo.titulo_id, version: 1, llave_rsa_id: llaves.profesor.id, firma_rsa: firma };
    const sinFallos = await llamar(aprobarTitulo, '/api/aprobar-titulo', { token: tokens.profesor, cuerpo: { ...base, contingencia: true } });
    expect(sinFallos.datos.error.codigo).toBe('CONTINGENCIA_NO_PERMITIDA');
    const garabato = Array.from({ length: 1024 }, (_, i) => (i % 97 === 0 ? 1 : 0));
    const f1 = await llamar(aprobarTitulo, '/api/aprobar-titulo', { token: tokens.profesor, cuerpo: { ...base, caracteristicas: garabato } });
    const f2 = await llamar(aprobarTitulo, '/api/aprobar-titulo', { token: tokens.profesor, cuerpo: { ...base, caracteristicas: garabato } });
    expect(f1.estado).toBe(422);
    expect(f2.datos.error.contingencia_disponible).toBe(true);
    const ok = await llamar(aprobarTitulo, '/api/aprobar-titulo', { token: tokens.profesor, cuerpo: { ...base, caracteristicas: firmaBase } });
    expect(ok.estado).toBe(200);
    expect(ok.datos.estado).toBe('aprobado_profesor');
    const doble = await llamar(aprobarTitulo, '/api/aprobar-titulo', { token: tokens.profesor, cuerpo: { ...base, caracteristicas: firmaBase } });
    expect(doble.estado).toBe(409);
  }, 60000);

  it('director aprueba con rostro y el título queda emitido', async () => {
    const firma = await firmarTexto(llaves.director.privada, mensajeTitulo(titulo.titulo_id, titulo.hash_sha512));
    const r = await llamar(aprobarTitulo, '/api/aprobar-titulo', { token: tokens.director,
      cuerpo: { titulo_id: titulo.titulo_id, version: 2, llave_rsa_id: llaves.director.id, firma_rsa: firma, caracteristicas: ruido(rostroBase, 0.02) } });
    expect(r.estado).toBe(200);
    expect(r.datos.estado).toBe('emitido');
  }, 30000);

  it('el estudiante descarga el PDF; su SHA-512 y las dos firmas se verifican como en la página pública', async () => {
    const d = await llamar(descargarTitulo, `/api/descargar-titulo?titulo_id=${titulo.titulo_id}`, { metodo: 'GET', token: tokens.estudiante });
    expect(d.estado).toBe(200);
    expect(await sha512Hex(d.datos)).toBe(titulo.hash_sha512);

    const { data: fila } = await admin.from('titulos').select('codigo_qr').eq('titulo_id', titulo.titulo_id).single();
    const v = await llamar(verificar, `/api/verificar?codigo=${fila.codigo_qr}`, { metodo: 'GET' });
    expect(v.estado).toBe(200);
    expect(v.datos.estado).toBe('emitido');
    expect(v.datos.aprobaciones).toHaveLength(2);
    for (const a of v.datos.aprobaciones) {
      expect(await verificarTexto(a.llave_publica, mensajeTitulo(v.datos.titulo_id, v.datos.hash_sha512), a.firma_rsa)).toBe(true);
    }
    const hashContenido = createHash('sha512').update(jsonCanonico({ codigo_qr: v.datos.codigo_qr, contenido: v.datos.contenido })).digest('hex');
    expect(hashContenido).toBe(titulo.hash_contenido);

    const alterado = new Uint8Array(d.datos);
    alterado[alterado.length - 10] ^= 1;
    expect(await sha512Hex(alterado)).not.toBe(titulo.hash_sha512);
  }, 30000);

  it('auditor: umbral con bloqueo optimista, bitácora íntegra, revocación y recuperación', async () => {
    const { data: u } = await admin.from('configuracion_umbrales').select('version').eq('factor', 'firma').single();
    const mas = await llamar(ajustarUmbral, '/api/admin-ajustar-umbral', { token: tokens.auditor, cuerpo: { factor: 'firma', delta: 5, version: u.version } });
    expect(mas.estado).toBe(200);
    const vieja = await llamar(ajustarUmbral, '/api/admin-ajustar-umbral', { token: tokens.auditor, cuerpo: { factor: 'firma', delta: -5, version: u.version } });
    expect(vieja.estado).toBe(409);
    await llamar(ajustarUmbral, '/api/admin-ajustar-umbral', { token: tokens.auditor, cuerpo: { factor: 'firma', delta: -5, version: mas.datos.version } });

    const b = await llamar(verificarBitacora, '/api/admin-verificar-bitacora', { metodo: 'GET', token: tokens.auditor });
    expect(b.datos.integra).toBe(true);
    const noAuditor = await llamar(verificarBitacora, '/api/admin-verificar-bitacora', { metodo: 'GET', token: tokens.estudiante });
    expect(noAuditor.estado).toBe(403);

    const rec = await llamar(recuperar, '/api/admin-recuperar-contrasena', { token: tokens.auditor, cuerpo: { usuario_id: ids.estudiante } });
    expect(rec.datos.contrasena_temporal).toHaveLength(14);

    const rev = await llamar(revocar, '/api/admin-revocar-titulo', { token: tokens.auditor, cuerpo: { titulo_id: titulo.titulo_id, version: 3, motivo: 'Prueba de revocación' } });
    expect(rev.estado).toBe(204);
    const { data: fila } = await admin.from('titulos').select('codigo_qr, estado').eq('titulo_id', titulo.titulo_id).single();
    expect(fila.estado).toBe('revocado');
  }, 60000);

  it('5 contraseñas malas (aun en paralelo) bloquean 1 minuto y el auditor desbloquea', async () => {
    const correo = `profesor.${sufijo}@prueba.test`;
    const malas = await Promise.all(Array.from({ length: 8 }, () => llamar(login, '/api/login', { cuerpo: { correo, contrasena: 'Equivocada#2026' } })));
    expect(malas.filter((r) => r.estado === 401)).toHaveLength(5);
    expect(malas.filter((r) => r.estado === 423)).toHaveLength(3);
    const bloqueado = await llamar(login, '/api/login', { cuerpo: { correo, contrasena: CLAVES.profesor } });
    expect(bloqueado.estado).toBe(423);
    const d = await llamar(desbloquear, '/api/admin-desbloquear', { token: tokens.auditor, cuerpo: { usuario_id: ids.profesor } });
    expect(d.estado).toBe(204);
    const ok = await llamar(login, '/api/login', { cuerpo: { correo, contrasena: CLAVES.profesor } });
    expect(ok.estado).toBe(200);
  }, 60000);
});
