// POST /api/crear-titulo · Director: arma el título desde la plantilla, genera el PDF con QR,
// calcula su SHA-512 (T2), lo cifra como .esid (T4) y lo deja en estado «pendiente»
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { generarPdfTitulo } from '../lib/pdf.mjs';
import { empaquetarEsid } from '../lib/esid.mjs';
import { jsonCanonico } from '../lib/json-canonico.mjs';
import { leerVariable } from '../lib/entorno.mjs';

const BUCKET = 'titulos-esid';
const VIOLACION_UNICA = '23505';

export const config = { path: '/api/crear-titulo' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const director = await exigirRol(req, admin, 'director');
  const cuerpo = await leerCuerpo(req, esquemas.crearTitulo);
  const { estudiante, plantilla } = await cargarDatos(admin, cuerpo);

  const numero = await siguienteNumero(admin, cuerpo.fecha_emision);
  const codigoQr = randomBytes(16).toString('base64url');            // 128 bits (A10)
  const base = plantilla.contenido_base;
  const contenido = {
    estudiante: estudiante.nombre_completo, fecha_emision: cuerpo.fecha_emision, numero,
    grado: base.grado, nombre_titulo: base.nombre_titulo, competencias: base.competencias,
    firmantes: {
      profesor: { nombre: base.firmantes.profesor.nombre, cargo: base.firmantes.profesor.cargo },
      director: { nombre: base.firmantes.director.nombre, cargo: base.firmantes.director.cargo },
    },
  };
  // El PDF no puede llevar impreso su propio hash: imprime el del contenido (plan §3.2)
  const hashContenido = createHash('sha512').update(jsonCanonico({ codigo_qr: codigoQr, contenido })).digest('hex');
  const pdf = await generarPdfTitulo({
    ...contenido, codigo_qr: codigoQr, hash_contenido: hashContenido,
    url_verificacion: `${leerVariable('SITIO_URL').replace(/\/$/, '')}/verificar/${codigoQr}`,
    trazos: { profesor: base.firmantes.profesor.trazo_png, director: base.firmantes.director.trazo_png },
  });
  const hashPdf = createHash('sha512').update(pdf).digest('hex');

  const tituloId = randomUUID();
  const ruta = `titulos/${tituloId}.esid`;
  await insertarTitulo(admin, { titulo_id: tituloId, usuario_id: estudiante.usuario_id,
    plantilla_titulo_id: plantilla.plantilla_titulo_id, contenido, hash_sha512: hashPdf, ruta_esid: ruta, codigo_qr: codigoQr });
  await subirEsid(admin, tituloId, ruta, pdf);

  await registrarEvento(admin, director.usuario_id, 'titulo_creado', { titulo_id: tituloId, numero, hash_sha512: hashPdf });
  return responderJson(201, { titulo_id: tituloId, numero, hash_sha512: hashPdf, hash_contenido: hashContenido, version: 1, estado: 'pendiente' });
});

async function cargarDatos(admin, cuerpo) {
  const { data: estudiante, error: e1 } = await admin.from('perfiles').select('usuario_id, nombre_completo, rol')
    .eq('usuario_id', cuerpo.usuario_id).maybeSingle();
  if (e1) throw new Error(`perfiles: ${e1.message}`);
  if (!estudiante || estudiante.rol !== 'estudiante') throw new ErrorApi(404, 'ESTUDIANTE_NO_EXISTE', 'El estudiante no existe.');
  const { data: plantilla, error: e2 } = await admin.from('plantillas_titulo').select('plantilla_titulo_id, contenido_base')
    .eq('plantilla_titulo_id', cuerpo.plantilla_titulo_id).maybeSingle();
  if (e2) throw new Error(`plantillas_titulo: ${e2.message}`);
  if (!plantilla) throw new ErrorApi(404, 'PLANTILLA_NO_EXISTE', 'La plantilla no existe.');
  // Revisión previa para no generar el PDF en vano; el índice único es la barrera real (doble clic)
  const { count, error: e3 } = await admin.from('titulos').select('titulo_id', { count: 'exact', head: true })
    .eq('usuario_id', cuerpo.usuario_id).eq('plantilla_titulo_id', cuerpo.plantilla_titulo_id).neq('estado', 'revocado');
  if (e3) throw new Error(`titulos: ${e3.message}`);
  if (count > 0) throw new ErrorApi(409, 'TITULO_DUPLICADO', 'Ese estudiante ya tiene un título vigente con esta plantilla.');
  return { estudiante, plantilla };
}

async function siguienteNumero(admin, fecha) {
  const { data, error } = await admin.rpc('siguiente_numero_titulo');
  if (error) throw new Error(`siguiente_numero_titulo: ${error.message}`);
  return `ESID-${fecha.slice(0, 4)}-${String(data).padStart(6, '0')}`;
}

async function insertarTitulo(admin, fila) {
  const { error } = await admin.from('titulos').insert(fila);
  if (error?.code === VIOLACION_UNICA) throw new ErrorApi(409, 'TITULO_DUPLICADO', 'Ese estudiante ya tiene un título vigente con esta plantilla.');
  if (error) throw new Error(`titulos: ${error.message}`);
}

// Si la subida falla, se borra la fila para no dejar un título sin archivo
async function subirEsid(admin, tituloId, ruta, pdf) {
  const { error } = await admin.storage.from(BUCKET)
    .upload(ruta, empaquetarEsid(pdf, tituloId), { contentType: 'application/octet-stream', upsert: false });
  if (error) {
    await admin.from('titulos').delete().eq('titulo_id', tituloId);
    throw new Error(`storage: ${error.message}`);
  }
}
