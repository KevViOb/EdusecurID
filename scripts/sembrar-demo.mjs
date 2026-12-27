// Crea los usuarios de demostración (plan §2.4) y completa los firmantes de la plantilla.
// Las contraseñas NO están en el repositorio: si DEMO_CLAVE_* está vacía se genera una temporal,
// se imprime una sola vez en la consola y el primer ingreso obliga a cambiarla.
// Uso: node --env-file=.env scripts/sembrar-demo.mjs
// Variables: SUPABASE_URL, SUPABASE_SECRET_KEY, DEMO_DOMINIO, DEMO_CLAVE_AUDITOR, DEMO_CLAVE_PROFESOR,
//            DEMO_CLAVE_DIRECTOR, DEMO_CLAVE_ESTUDIANTE, DEMO_NOMBRE_PROFESOR, DEMO_NOMBRE_DIRECTOR
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { aBytea, crearClienteAdmin } from '../netlify/lib/supabase-admin.mjs';
import { crearCredencial, generarTemporal, revisarPolitica } from '../netlify/lib/pbkdf2.mjs';
import { registrarEvento } from '../netlify/lib/bitacora.mjs';

const CARPETA_FIRMAS = new URL('../recursos/firmas/', import.meta.url);

function usuariosDemo() {
  const dominio = process.env.DEMO_DOMINIO ?? 'edusecurid.demo';
  return [
    { rol: 'auditor', correo: `auditor.demo@${dominio}`, nombre: process.env.DEMO_NOMBRE_AUDITOR ?? 'Auditor Demo', clave: claveDemo('DEMO_CLAVE_AUDITOR'), temporal: true },
    { rol: 'profesor', correo: `profesor.demo@${dominio}`, nombre: process.env.DEMO_NOMBRE_PROFESOR ?? 'Profesor Demo', clave: claveDemo('DEMO_CLAVE_PROFESOR'), temporal: true },
    { rol: 'director', correo: `director.demo@${dominio}`, nombre: process.env.DEMO_NOMBRE_DIRECTOR ?? 'Director Demo', clave: claveDemo('DEMO_CLAVE_DIRECTOR'), temporal: true },
    { rol: 'estudiante', correo: `estudiante.demo@${dominio}`, nombre: process.env.DEMO_NOMBRE_ESTUDIANTE ?? 'Estudiante Demo', clave: claveDemo('DEMO_CLAVE_ESTUDIANTE'), temporal: true },
  ];
}

// Usa la clave del .env si existe; si no, genera una temporal que cumple la política
function claveDemo(variable) {
  const valor = process.env[variable]?.trim();
  return valor ? valor : generarTemporal();
}

// Crea un usuario si no existe; devuelve { usuarioId, creado }
export async function crearUsuarioDemo(admin, usuario) {
  const faltas = revisarPolitica(usuario.clave);
  if (faltas.length) throw new Error(`La clave de ${usuario.rol} necesita: ${faltas.join(', ')}`);

  const { data: existente } = await admin.from('perfiles').select('usuario_id').eq('correo', usuario.correo).maybeSingle();
  if (existente) return { usuarioId: existente.usuario_id, creado: false };

  const { data, error } = await admin.auth.admin.createUser({
    email: usuario.correo, password: randomBytes(32).toString('base64url'), email_confirm: true,
  });
  if (error) throw new Error(`Auth (${usuario.correo}): ${error.message}`);
  const usuarioId = data.user.id;
  const { sal, hash, iteraciones } = await crearCredencial(usuario.clave);
  const { error: e1 } = await admin.from('perfiles').insert({ usuario_id: usuarioId, nombre_completo: usuario.nombre, correo: usuario.correo, rol: usuario.rol });
  if (e1) throw new Error(`perfiles: ${e1.message}`);
  const { error: e2 } = await admin.from('credenciales').insert({
    usuario_id: usuarioId, hash_pbkdf2: aBytea(hash), sal: aBytea(sal), iteraciones, contrasena_temporal: Boolean(usuario.temporal),
  });
  if (e2) throw new Error(`credenciales: ${e2.message}`);
  await registrarEvento(admin, null, 'alta_usuario', { usuario_id: usuarioId, rol: usuario.rol, origen: 'semilla' });
  return { usuarioId, creado: true };
}

// Pone los nombres reales de Profesor y Director y sus trazos decorativos en la plantilla
export async function completarPlantilla(admin, nombreProfesor, nombreDirector) {
  const { data: plantillas, error } = await admin.from('plantillas_titulo').select('plantilla_titulo_id, contenido_base');
  if (error) throw new Error(`plantillas_titulo: ${error.message}`);
  for (const p of plantillas) {
    const base = p.contenido_base;
    base.firmantes.profesor = { ...base.firmantes.profesor, nombre: nombreProfesor,
      trazo_png: readFileSync(new URL('profesor.png', CARPETA_FIRMAS)).toString('base64') };
    base.firmantes.director = { ...base.firmantes.director, nombre: nombreDirector,
      trazo_png: readFileSync(new URL('director.png', CARPETA_FIRMAS)).toString('base64') };
    const { error: e } = await admin.from('plantillas_titulo').update({ contenido_base: base }).eq('plantilla_titulo_id', p.plantilla_titulo_id);
    if (e) throw new Error(`plantillas_titulo: ${e.message}`);
  }
}

async function main() {
  const admin = crearClienteAdmin();
  const usuarios = usuariosDemo();
  const filas = [];
  for (const usuario of usuarios) {
    const { creado } = await crearUsuarioDemo(admin, usuario);
    console.log(`Listo: ${usuario.rol} → ${usuario.correo}${creado ? '' : ' (ya existía, su contraseña no cambió)'}`);
    filas.push({ Rol: usuario.rol, Correo: usuario.correo, 'Contraseña temporal': creado ? usuario.clave : '(sin cambios)' });
  }
  console.log('\nCuentas de la demo. Anótelas en un lugar privado: no se vuelven a mostrar.');
  console.table(filas);
  console.log('En el primer ingreso cada cuenta debe cambiar su contraseña.');
  await completarPlantilla(admin, usuarios[1].nombre, usuarios[2].nombre);
  console.log('Plantilla actualizada con los firmantes. Cada rol interno registra su biometría al primer ingreso.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('No se pudo sembrar:', error.message);
    process.exit(1);
  });
}
