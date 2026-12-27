// POST /api/aprobar-titulo · Profesor (firma) o Director (rostro): biometría contra el umbral,
// firma RSA del mensaje del título y transición atómica con bloqueo optimista (D3, D5, D6)
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemaCaracteristicas, esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { aBytea, crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { cargarPlantilla, FACTOR_POR_ROL, leerUmbral } from '../lib/plantillas.mjs';
import { compararCaracteristicas } from '../lib/biometria.mjs';
import { mensajeTitulo, verificarFirma } from '../lib/rsa.mjs';

const FALLOS_PARA_CONTINGENCIA = 2;
const VENTANA_CONTINGENCIA_MS = 10 * 60 * 1000;

export const config = { path: '/api/aprobar-titulo' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const perfil = await exigirRol(req, admin, 'profesor', 'director');
  const cuerpo = await leerCuerpo(req, esquemas.aprobarTitulo);
  const factor = FACTOR_POR_ROL[perfil.rol];

  const titulo = await cargarTitulo(admin, cuerpo.titulo_id);
  const llave = await cargarLlave(admin, cuerpo.llave_rsa_id, perfil.usuario_id, factor);

  // La cámara no detectó un rostro: cuenta como intento fallido para que el plan B (D6) sea alcanzable.
  // Equivale a mandar características que no pasan; queda en la bitácora (deficiencia 13 del manual)
  if (cuerpo.captura_fallida) await registrarCapturaFallida(admin, perfil.usuario_id, factor, titulo.titulo_id);

  let puntaje = null;
  let umbral = null;
  if (cuerpo.contingencia) {
    await exigirFallosPrevios(admin, perfil.usuario_id, titulo.titulo_id);
  } else {
    ({ puntaje, umbral } = await compararBiometria(admin, perfil.usuario_id, factor, titulo.titulo_id, cuerpo.caracteristicas));
  }

  if (!verificarFirma(llave.llave_publica, mensajeTitulo(titulo.titulo_id, titulo.hash_sha512), cuerpo.firma_rsa)) {
    throw new ErrorApi(422, 'FIRMA_INVALIDA', 'La firma RSA no corresponde a este título.');
  }

  const { data, error } = await admin.rpc('aprobar_titulo', {
    p_titulo_id: titulo.titulo_id, p_version: cuerpo.version, p_usuario_id: perfil.usuario_id, p_factor: factor,
    p_llave_rsa_id: llave.llave_rsa_id, p_puntaje: puntaje, p_contingencia: cuerpo.contingencia,
    p_firma_rsa: aBytea(Buffer.from(cuerpo.firma_rsa, 'base64')),
  });
  if (error) await traducirErrorRpc(admin, error, perfil.usuario_id, titulo);

  const fila = Array.isArray(data) ? data[0] : data;
  return responderJson(200, { estado: fila.estado, version: fila.version, puntaje, umbral, contingencia: cuerpo.contingencia });
});

async function cargarTitulo(admin, tituloId) {
  const { data, error } = await admin.from('titulos').select('titulo_id, hash_sha512, estado, version')
    .eq('titulo_id', tituloId).maybeSingle();
  if (error) throw new Error(`titulos: ${error.message}`);
  if (!data) throw new ErrorApi(404, 'TITULO_NO_EXISTE', 'El título no existe.');
  return data;
}

async function cargarLlave(admin, llaveId, usuarioId, factor) {
  const { data, error } = await admin.from('llaves_rsa').select('llave_rsa_id, llave_publica')
    .eq('llave_rsa_id', llaveId).eq('usuario_id', usuarioId).eq('factor', factor).maybeSingle();
  if (error) throw new Error(`llaves_rsa: ${error.message}`);
  if (!data) throw new ErrorApi(403, 'LLAVE_INVALIDA', 'La llave RSA no es suya o no corresponde a su factor.');
  return data;
}

async function contarFallos(admin, usuarioId, tituloId) {
  const desde = new Date(Date.now() - VENTANA_CONTINGENCIA_MS).toISOString();
  const { count, error } = await admin.from('bitacora').select('evento_id', { count: 'exact', head: true })
    .eq('usuario_id', usuarioId).eq('accion', 'biometria_fallida')
    .eq('detalle->>titulo_id', tituloId).gte('creado_en', desde);
  if (error) throw new Error(`bitacora: ${error.message}`);
  return count;
}

async function compararBiometria(admin, usuarioId, factor, tituloId, caracteristicas) {
  if (!esquemaCaracteristicas[factor].safeParse(caracteristicas).success) {
    throw new ErrorApi(400, 'DATOS_INVALIDOS', 'Faltan las características biométricas o tienen formato incorrecto.');
  }
  const plantilla = await cargarPlantilla(admin, usuarioId, factor);
  const umbral = await leerUmbral(admin, factor);
  const puntaje = compararCaracteristicas(factor, plantilla, caracteristicas);
  if (puntaje < umbral) {
    await registrarEvento(admin, usuarioId, 'biometria_fallida', { titulo_id: tituloId, factor, puntaje, umbral });
    const fallos = await contarFallos(admin, usuarioId, tituloId);
    throw new ErrorApi(422, 'BIOMETRIA_NO_COINCIDE', `No alcanzó el umbral (${puntaje} % de ${umbral} %).`,
      { puntaje, umbral, fallos, contingencia_disponible: fallos >= FALLOS_PARA_CONTINGENCIA });
  }
  return { puntaje, umbral };
}

async function registrarCapturaFallida(admin, usuarioId, factor, tituloId) {
  await registrarEvento(admin, usuarioId, 'biometria_fallida', { titulo_id: tituloId, factor, motivo: 'sin_captura' });
  const fallos = await contarFallos(admin, usuarioId, tituloId);
  throw new ErrorApi(422, 'BIOMETRIA_NO_COINCIDE', 'No se pudo capturar el factor biométrico.',
    { puntaje: null, fallos, contingencia_disponible: fallos >= FALLOS_PARA_CONTINGENCIA });
}

// Plan B (D6): solo después de 2 fallos biométricos en los últimos 10 minutos
async function exigirFallosPrevios(admin, usuarioId, tituloId) {
  if (await contarFallos(admin, usuarioId, tituloId) < FALLOS_PARA_CONTINGENCIA) {
    throw new ErrorApi(422, 'CONTINGENCIA_NO_PERMITIDA', 'La contingencia solo se habilita después de 2 intentos biométricos fallidos.');
  }
}

async function traducirErrorRpc(admin, error, usuarioId, titulo) {
  if (error.message?.includes('CONFLICTO_VERSION')) {
    await registrarEvento(admin, usuarioId, 'conflicto_version', { titulo_id: titulo.titulo_id, estado: titulo.estado });
    throw new ErrorApi(409, 'CONFLICTO_VERSION', 'El título cambió o ya fue aprobado. Se recargará su estado real.');
  }
  if (error.message?.includes('ROL_O_FACTOR_INVALIDO') || error.message?.includes('LLAVE_INVALIDA')) {
    throw new ErrorApi(403, 'ROL_NO_PERMITIDO', 'Su rol o su llave no pueden aprobar este título.');
  }
  throw new Error(`aprobar_titulo: ${error.message}`);
}
