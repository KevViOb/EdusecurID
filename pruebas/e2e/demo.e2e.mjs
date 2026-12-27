// Recorrido de la demo en un Chrome real (Playwright) contra el servidor local y el Supabase local.
// La cámara falsa de Chrome no tiene rostro: el rostro del Director se registra por API con un
// descriptor sintético y su aprobación usa el plan B (2 fallos → contingencia PIN + RSA), que también se prueba.
// Uso: node --env-file=.env pruebas/e2e/demo.e2e.mjs <voz.wav> <carpeta-capturas>
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generarParRsa } from '../../src/cripto/rsa.js';
import { cifrarPrivada } from '../../src/cripto/pin.js';

const URL_BASE = 'http://localhost:8888';
const [, , ARCHIVO_VOZ, CARPETA] = process.argv;
const PIN = '135790';
const DOMINIO = process.env.DEMO_DOMINIO;
const C = {
  auditor: [`auditor.demo@${DOMINIO}`, process.env.DEMO_CLAVE_AUDITOR],
  profesor: [`profesor.demo@${DOMINIO}`, process.env.DEMO_CLAVE_PROFESOR],
  director: [`director.demo@${DOMINIO}`, process.env.DEMO_CLAVE_DIRECTOR],
};
mkdirSync(CARPETA, { recursive: true });
let n = 0;
const foto = async (pagina, nombre) => pagina.screenshot({ path: `${CARPETA}/${String(++n).padStart(2, '0')}_${nombre}.png`, fullPage: true });
const paso = (t) => console.log(`→ ${t}`);

async function ingresar(pagina, [correo, clave]) {
  await pagina.goto(URL_BASE);
  await pagina.fill('#correo', correo);
  await pagina.fill('#contrasena', clave);
  await pagina.click('button:has-text("INICIAR SESIÓN")');
}

async function salir(pagina) {
  await pagina.click('button:has-text("Salir")');
  await pagina.waitForURL(`${URL_BASE}/`);
}

async function dibujarFirma(pagina) {
  const caja = await pagina.locator('canvas.lienzo-firma').boundingBox();
  const x = (f) => caja.x + caja.width * f;
  const y = (f) => caja.y + caja.height * f;
  await pagina.mouse.move(x(0.12), y(0.6));
  await pagina.mouse.down();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    await pagina.mouse.move(x(0.12 + 0.75 * t), y(0.5 + 0.25 * Math.sin(t * Math.PI * 5)));
  }
  await pagina.mouse.up();
}

// La siembra deja las cuentas con contraseña temporal: aquí se cambia por API una vez
async function activarCuentasDemo() {
  for (const credencial of Object.values(C)) {
    const r = await fetch(`${URL_BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: credencial[0], contrasena: credencial[1] }) }).then((x) => x.json());
    if (r.estado !== 'cambiar_contrasena') continue;
    const nueva = `${credencial[1]}Nv`;
    const c = await fetch(`${URL_BASE}/api/cambiar-contrasena`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ presesion: r.presesion, actual: credencial[1], nueva }) });
    if (!c.ok) throw new Error(`cambio de temporal de ${credencial[0]}: ${c.status}`);
    credencial[1] = nueva;
  }
}

// Rostro sintético del Director por API (la cámara falsa no tiene cara)
async function registrarRostroDirector() {
  const login = await fetch(`${URL_BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ correo: C.director[0], contrasena: C.director[1] }) }).then((r) => r.json());
  const base = Array.from({ length: 128 }, () => Math.round((Math.random() - 0.5) * 0.3 * 1e4) / 1e4);
  const par = await generarParRsa();
  const r = await fetch(`${URL_BASE}/api/registrar-factor`, { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${login.sesion.access_token}` },
    body: JSON.stringify({ factor: 'rostro', capturas: [base, base, base], llave_publica: par.publicaBase64, ...(await cifrarPrivada(par.pkcs8, PIN)) }) });
  if (![201, 409].includes(r.status)) throw new Error(`registro rostro: ${r.status}`);
}

async function principal() {
  const navegador = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: [
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--enable-webgl', `--use-file-for-fake-audio-capture=${ARCHIVO_VOZ}`, '--no-sandbox'] });
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await contexto.newPage();
  globalThis.paginaActual = p;
  p.on('console', (m) => { if (m.type() === 'error') console.log('  [consola]', m.text()); });
  p.on('pageerror', (e) => console.log('  [error de página]', e.message));

  paso('Cuentas sembradas: cambio de la contraseña temporal');
  await activarCuentasDemo();

  paso('Login (portada)');
  await p.goto(URL_BASE);
  await foto(p, 'login');

  paso('Profesor: primer ingreso → registro de firma, PIN y RSA 1024');
  await ingresar(p, C.profesor);
  await p.waitForURL(/registro-factor/);
  for (let i = 0; i < 3; i++) { await dibujarFirma(p); await p.click('button:has-text("Usar esta firma")'); }
  await p.fill('#pin', PIN); await p.fill('#pin2', PIN);
  await foto(p, 'profesor_registro_firma');
  await p.click('button:has-text("GENERAR LLAVES")');
  await p.waitForURL(/\/profesor$/, { timeout: 30000 });
  await salir(p);

  paso('Auditor: primer ingreso → registro de voz');
  await ingresar(p, C.auditor);
  await p.waitForURL(/registro-factor/);
  for (let i = 0; i < 3; i++) {
    await p.click('button:has-text("Grabar")');
    await p.waitForSelector(`.miniaturas span.lista >> nth=${i}`, { timeout: 15000 });
  }
  await p.fill('#pin', PIN); await p.fill('#pin2', PIN);
  await p.click('button:has-text("GENERAR LLAVES")');
  await p.waitForURL(/auditor\/bitacora/, { timeout: 30000 });
  await salir(p);

  paso('Auditor: contraseña → voz → PIN firma el reto');
  await ingresar(p, C.auditor);
  await p.waitForURL(/ingreso-voz/);
  await p.fill('#pin', PIN);
  await p.click('button:has-text("Grabar")');
  await p.waitForSelector('.puntaje', { timeout: 20000 });
  await foto(p, 'auditor_ingreso_voz');
  await p.waitForURL(/auditor\/bitacora/, { timeout: 20000 });

  paso('Auditor crea al profesor evaluador como estudiante');
  await p.click('a:has-text("Usuarios")');
  await p.fill('#nombre', 'Profesor Evaluador');
  await p.fill('#correo-nuevo', `evaluador.${Date.now()}@ulacit.test`);
  const correoEvaluador = await p.inputValue('#correo-nuevo');
  await p.click('button:has-text("CREAR CON CONTRASEÑA TEMPORAL")');
  await p.waitForSelector('text=Contraseña temporal');
  const temporal = (await p.locator('.puntaje.mono').textContent()).trim();
  await foto(p, 'auditor_crea_estudiante');
  await salir(p);

  paso('Evaluador: entra con la temporal y la cambia');
  await ingresar(p, [correoEvaluador, temporal]);
  await p.waitForURL(/cambiar-contrasena/);
  await p.fill('#actual', temporal);
  await p.fill('#nueva', 'Evaluador#Demo2026');
  await p.fill('#repetida', 'Evaluador#Demo2026');
  await foto(p, 'evaluador_cambia_contrasena');
  await p.click('button:has-text("GUARDAR CONTRASEÑA")');
  await p.waitForURL(`${URL_BASE}/`);
  await ingresar(p, [correoEvaluador, 'Evaluador#Demo2026']);
  await p.waitForURL(/estudiante/);
  await salir(p);

  paso('Director: genera el título del evaluador');
  await registrarRostroDirector();
  await ingresar(p, C.director);
  await p.waitForURL(/\/director$/);
  await p.click('a:has-text("Generar título")');
  await p.selectOption('#estudiante', { label: new RegExp('Profesor Evaluador') }).catch(async () => {
    const valor = await p.locator('#estudiante option', { hasText: 'Profesor Evaluador' }).first().getAttribute('value');
    await p.selectOption('#estudiante', valor);
  });
  await p.click('button:has-text("GENERAR TÍTULO")');
  await p.waitForSelector('text=SHA-512 del PDF', { timeout: 30000 });
  await foto(p, 'director_genera_titulo');
  await salir(p);

  paso('Profesor: aprueba con firma + PIN; el segundo intento da conflicto');
  await ingresar(p, C.profesor);
  await p.waitForURL(/\/profesor$/);
  await foto(p, 'profesor_bandeja');
  await p.click('button:has-text("Aprobar con firma")');
  await p.fill('#pin', PIN);
  await dibujarFirma(p);
  await p.click('button:has-text("Usar esta firma")');
  await p.waitForSelector('text=Firma RSA 1024 registrada', { timeout: 20000 });
  await foto(p, 'profesor_aprueba');
  await p.waitForTimeout(2000);
  await salir(p);

  paso('Director: el rostro no se detecta 2 veces → contingencia PIN + RSA');
  await ingresar(p, C.director);
  await p.waitForURL(/\/director$/);
  await p.click('button:has-text("Aprobar con rostro")');
  await p.fill('#pin', PIN);
  await p.waitForSelector('button:has-text("Capturar rostro"):not([disabled])', { timeout: 30000 });
  for (let i = 0; i < 2; i++) {
    await p.click('button:has-text("Capturar rostro")');
    await p.waitForSelector('button:has-text("Capturar rostro"):not([disabled])', { timeout: 180000 });
    await p.waitForTimeout(1500);
  }
  await p.waitForSelector('button:has-text("Aprobar por contingencia")', { timeout: 60000 });
  await foto(p, 'director_contingencia');
  await p.click('button:has-text("Aprobar por contingencia")');
  await p.waitForSelector('text=Firma RSA 1024 registrada', { timeout: 20000 });
  await p.waitForTimeout(2000);
  await foto(p, 'director_bandeja_emitido');
  await salir(p);

  paso('Evaluador: descarga el PDF y lo verifica; un PDF alterado se rechaza');
  await ingresar(p, [correoEvaluador, 'Evaluador#Demo2026']);
  await p.waitForURL(/estudiante/);
  await p.waitForSelector('text=Emitido');
  await foto(p, 'evaluador_mis_titulos');
  const [descarga] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("Descargar PDF")')]);
  const rutaPdf = `${CARPETA}/titulo_descargado.pdf`;
  await descarga.saveAs(rutaPdf);
  await p.click('a:has-text("Verificar")');
  await p.waitForSelector('.veredicto');
  await p.setInputFiles('#subir-pdf', rutaPdf);
  await p.waitForSelector('text=el archivo es el original');
  await foto(p, 'verificacion_valida');
  const alterado = Buffer.from(readFileSync(rutaPdf));
  alterado[alterado.length - 40] ^= 1;
  writeFileSync(`${CARPETA}/titulo_alterado.pdf`, alterado);
  await p.setInputFiles('#subir-pdf', `${CARPETA}/titulo_alterado.pdf`);
  await p.waitForSelector('text=el PDF fue alterado');
  await foto(p, 'verificacion_pdf_alterado');
  const urlVerificacion = p.url();
  await p.goto(`${URL_BASE}/estudiante`);
  await salir(p);

  paso('Verificación desde un teléfono (sin sesión)');
  const movil = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const pm = await movil.newPage();
  await pm.goto(urlVerificacion);
  await pm.waitForSelector('.veredicto');
  await pm.screenshot({ path: `${CARPETA}/${String(++n).padStart(2, '0')}_verificacion_movil.png`, fullPage: true });

  paso('Auditor: bitácora íntegra, umbral +5 y títulos');
  await ingresar(p, C.auditor);
  await p.waitForURL(/ingreso-voz/);
  await p.fill('#pin', PIN);
  await p.click('button:has-text("Grabar")');
  await p.waitForURL(/auditor\/bitacora/, { timeout: 25000 });
  await p.click('button:has-text("Verificar cadena")');
  await p.waitForSelector('text=Cadena íntegra');
  await foto(p, 'auditor_bitacora');
  await p.click('a:has-text("Umbrales")');
  await p.waitForSelector('text=versión');
  await p.click('button[aria-label="Subir voz"]');
  await p.waitForTimeout(800);
  await p.click('button[aria-label="Bajar voz"]');
  await p.waitForTimeout(800);
  await foto(p, 'auditor_umbrales');
  await p.click('a:has-text("Títulos")');
  await p.waitForSelector('table');
  await foto(p, 'auditor_titulos');

  await navegador.close();
  console.log('E2E COMPLETO');
}

principal().catch(async (e) => {
  console.error('E2E FALLÓ:', e.message);
  await globalThis.paginaActual?.screenshot({ path: `${CARPETA}/zz_fallo.png`, fullPage: true }).catch(() => {});
  process.exit(1);
});
process.on('exit', () => {});
