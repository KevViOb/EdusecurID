// Respuestas JSON con un formato de error común para todas las funciones:
// { "error": { "codigo": "CONFLICTO_VERSION", "mensaje": "…" } }

const CABECERAS_JSON = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

// Error que una función lanza a propósito; el envoltorio lo convierte en respuesta
export class ErrorApi extends Error {
  constructor(estado, codigo, mensaje, extra = {}) {
    super(mensaje);
    this.estado = estado;
    this.codigo = codigo;
    this.extra = extra;
  }
}

export function responderJson(estado, cuerpo) {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: CABECERAS_JSON });
}

export function responderVacio() {
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

// Envuelve el manejador: método permitido, errores controlados y nada de trazas al cliente
export function crearManejador(metodo, manejador) {
  return async (req, contexto) => {
    if (req.method !== metodo) {
      return responderJson(405, { error: { codigo: 'METODO_NO_PERMITIDO', mensaje: `Use ${metodo}.` } });
    }
    try {
      return await manejador(req, contexto);
    } catch (error) {
      if (error instanceof ErrorApi) {
        return responderJson(error.estado, { error: { codigo: error.codigo, mensaje: error.message, ...error.extra } });
      }
      // Solo el nombre y el mensaje: nunca cuerpos, contraseñas ni llaves en los logs
      console.error(`[${new URL(req.url).pathname}]`, error?.name, error?.message);
      return responderJson(500, { error: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado. Intente de nuevo.' } });
    }
  };
}
