// Llamadas a las funciones de Netlify (/api/*) con el JWT de la sesión y errores uniformes
import { supabase } from './supabase.js';

export class ErrorDeApi extends Error {
  constructor(estado, cuerpo) {
    super(cuerpo?.error?.mensaje ?? 'No se pudo completar la operación.');
    this.estado = estado;
    this.codigo = cuerpo?.error?.codigo ?? 'ERROR';
    this.detalle = cuerpo?.error ?? {};
  }
}

async function encabezados(conSesion) {
  const resultado = { 'content-type': 'application/json' };
  if (conSesion) {
    const { data } = await supabase.auth.getSession();
    if (data.session) resultado.authorization = `Bearer ${data.session.access_token}`;
  }
  return resultado;
}

export async function llamarApi(ruta, { metodo = 'POST', cuerpo, conSesion = true } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(`/api/${ruta}`, { method: metodo, headers: await encabezados(conSesion), body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  } catch {
    throw new ErrorDeApi(0, { error: { codigo: 'SIN_CONEXION', mensaje: 'Sin conexión con el servidor. Revise su internet.' } });
  }
  if (respuesta.status === 204) return null;
  const datos = await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new ErrorDeApi(respuesta.status, datos);
  return datos;
}

// Descarga binaria (PDF) con la sesión; devuelve los bytes
export async function descargarApi(ruta) {
  const respuesta = await fetch(`/api/${ruta}`, { headers: await encabezados(true) });
  if (!respuesta.ok) throw new ErrorDeApi(respuesta.status, await respuesta.json().catch(() => null));
  return new Uint8Array(await respuesta.arrayBuffer());
}
