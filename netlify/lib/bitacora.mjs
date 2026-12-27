// Escritura en la bitácora encadenada por medio de la RPC (el trigger calcula la cadena SHA-512)
export async function registrarEvento(admin, usuarioId, accion, detalle = {}) {
  const { error } = await admin.rpc('registrar_evento', {
    p_usuario_id: usuarioId ?? null,
    p_accion: accion,
    p_detalle: detalle,
  });
  if (error) {
    // La bitácora no debe tumbar la operación del usuario, pero sí quedar en el log del servidor
    console.error('[bitacora] no se pudo registrar', accion, error.message);
  }
}
