// GET /api/verificar?codigo=… · Público. Devuelve lo mínimo para que el navegador del visitante
// verifique el SHA-512 y las dos firmas RSA por su cuenta (WebCrypto)
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemas } from '../lib/validacion.mjs';
import { crearClienteAdmin, deBytea } from '../lib/supabase-admin.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';

export const config = { path: '/api/verificar' };

export default crearManejador('GET', async (req) => {
  const codigo = new URL(req.url).searchParams.get('codigo');
  if (!esquemas.codigoQr.safeParse(codigo).success) throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe un título con ese código.');

  const admin = crearClienteAdmin();
  const { data: titulo, error: errorTitulo } = await admin.from('titulos')
    .select('titulo_id, contenido, hash_sha512, estado, codigo_qr, creado_en, revocado_en')
    .eq('codigo_qr', codigo).maybeSingle();
  if (errorTitulo) throw new Error(`titulos: ${errorTitulo.message}`);
  if (!titulo) throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe un título con ese código.');

  const { data: aprobaciones, error } = await admin.from('aprobaciones')
    .select('factor, contingencia, firma_rsa, aprobado_en, llaves_rsa(llave_publica), perfiles(nombre_completo)')
    .eq('titulo_id', titulo.titulo_id).order('aprobado_en');
  if (error) throw new Error(`aprobaciones: ${error.message}`);

  await registrarEvento(admin, null, 'verificacion_publica', { titulo_id: titulo.titulo_id });
  return responderJson(200, {
    titulo_id: titulo.titulo_id, codigo_qr: titulo.codigo_qr, estado: titulo.estado,
    contenido: titulo.contenido, hash_sha512: titulo.hash_sha512,
    creado_en: titulo.creado_en, revocado_en: titulo.revocado_en,
    aprobaciones: aprobaciones.map((a) => ({
      factor: a.factor, rol: a.factor === 'firma' ? 'Profesor' : 'Director', nombre: a.perfiles?.nombre_completo,
      contingencia: a.contingencia, aprobado_en: a.aprobado_en,
      firma_rsa: deBytea(a.firma_rsa).toString('base64'), llave_publica: a.llaves_rsa?.llave_publica,
    })),
  });
});
