// POST /api/admin-crear-usuario · Auditor: crea el usuario con una contraseña temporal que se muestra una sola vez
import { randomBytes } from 'node:crypto';
import { crearManejador, ErrorApi, responderJson } from '../lib/respuestas.mjs';
import { esquemas, leerCuerpo } from '../lib/validacion.mjs';
import { aBytea, crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';
import { registrarEvento } from '../lib/bitacora.mjs';
import { crearCredencial, generarTemporal } from '../lib/pbkdf2.mjs';
import { ETIQUETAS, cifrarAesGcm, derivarClaveHija } from '../lib/hkdf.mjs';

export const config = { path: '/api/admin-crear-usuario' };

export default crearManejador('POST', async (req) => {
  const admin = crearClienteAdmin();
  const auditor = await exigirRol(req, admin, 'auditor');
  const cuerpo = await leerCuerpo(req, esquemas.crearUsuario);

  const { count } = await admin.from('perfiles').select('usuario_id', { count: 'exact', head: true }).eq('correo', cuerpo.correo);
  if (count > 0) throw new ErrorApi(409, 'CORREO_EN_USO', 'Ya existe un usuario con ese correo.');

  // La contraseña de Supabase Auth es aleatoria y nadie la conoce: la real vive solo como PBKDF2 (T5)
  const { data: creado, error } = await admin.auth.admin.createUser({
    email: cuerpo.correo, password: randomBytes(32).toString('base64url'), email_confirm: true,
  });
  if (error?.code === 'email_exists' || error?.status === 422) throw new ErrorApi(409, 'CORREO_EN_USO', 'Ya existe una cuenta con ese correo.');
  if (error) throw new Error(`auth.createUser: ${error.message}`);
  const usuarioId = creado.user.id;

  try {
    const temporal = generarTemporal();
    await insertarPerfil(admin, usuarioId, cuerpo);
    await insertarCredencial(admin, usuarioId, temporal);
    await registrarEvento(admin, auditor.usuario_id, 'alta_usuario', { usuario_id: usuarioId, rol: cuerpo.rol });
    return responderJson(201, { usuario_id: usuarioId, contrasena_temporal: temporal });
  } catch (fallo) {
    // Se borra el usuario de Auth (el perfil cae en cascada) para no dejar cuentas a medias
    await admin.auth.admin.deleteUser(usuarioId);
    throw fallo;
  }
});

// Cédula y teléfono cifrados con AES-256-GCM (clave HKDF «esid/datos/v1», AAD = usuario_id), Ley 8968
async function insertarPerfil(admin, usuarioId, cuerpo) {
  const fila = { usuario_id: usuarioId, nombre_completo: cuerpo.nombre_completo, correo: cuerpo.correo, rol: cuerpo.rol };
  if (cuerpo.cedula || cuerpo.telefono) {
    const sensibles = Buffer.from(JSON.stringify({ cedula: cuerpo.cedula, telefono: cuerpo.telefono }));
    const { nonce, cifrado } = cifrarAesGcm(derivarClaveHija(ETIQUETAS.datos), sensibles, usuarioId);
    fila.datos_sensibles_cifrados = aBytea(cifrado);
    fila.datos_nonce = aBytea(nonce);
  }
  const { error } = await admin.from('perfiles').insert(fila);
  if (error) throw new Error(`perfiles: ${error.message}`);
}

async function insertarCredencial(admin, usuarioId, temporal) {
  const { sal, hash, iteraciones } = await crearCredencial(temporal);
  const { error } = await admin.from('credenciales').insert({
    usuario_id: usuarioId, hash_pbkdf2: aBytea(hash), sal: aBytea(sal), iteraciones, contrasena_temporal: true,
  });
  if (error) throw new Error(`credenciales: ${error.message}`);
}
