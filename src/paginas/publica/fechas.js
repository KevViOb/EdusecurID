const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Copia de formatearFecha de netlify/lib/pdf.mjs: si cambia una, cambiar la otra.
// Misma fecha que se imprime en el PDF (sin depender de la zona horaria del visitante)
export function formatearFechaLarga(fechaIso) {
  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
}
