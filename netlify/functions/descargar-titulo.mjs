// GET /api/descargar-titulo?titulo_id=… · Estudiante dueño: descifra el .esid y entrega el PDF
import { crearManejador, ErrorApi } from '../lib/respuestas.mjs';
import { uuid } from '../lib/validacion.mjs';
import { crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { abrirEsid } from '../lib/esid.mjs';

const BUCKET = 'titulos-esid';

export const config = { path: '/api/descargar-titulo' };

export default crearManejador('GET', async (req) => {
  const admin = crearClienteAdmin();
  const estudiante = await exigirRol(req, admin, 'estudiante');
  const tituloId = new URL(req.url).searchParams.get('titulo_id');
  if (!uuid.safeParse(tituloId).success) throw new ErrorApi(400, 'DATOS_INVALIDOS', 'Falta el título.');

  const { data: titulo, error: errorTitulo } = await admin.from('titulos').select('titulo_id, estado, ruta_esid, contenido')
    .eq('titulo_id', tituloId).eq('usuario_id', estudiante.usuario_id).maybeSingle();
  if (errorTitulo) throw new Error(`titulos: ${errorTitulo.message}`);
  if (!titulo) throw new ErrorApi(404, 'TITULO_NO_EXISTE', 'El título no existe.');
  if (titulo.estado !== 'emitido') throw new ErrorApi(409, 'TITULO_NO_EMITIDO', 'El título todavía no tiene las dos aprobaciones.');

  const { data: archivo, error } = await admin.storage.from(BUCKET).download(titulo.ruta_esid);
  if (error) throw new Error(`storage: ${error.message}`);
  const pdf = abrirEsid(Buffer.from(await archivo.arrayBuffer()), titulo.titulo_id);

  await registrarEvento(admin, estudiante.usuario_id, 'descarga_titulo', { titulo_id: titulo.titulo_id });
  return new Response(pdf, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="titulo-${titulo.contenido.numero}.pdf"`,
      'cache-control': 'no-store',
    },
  });
});
