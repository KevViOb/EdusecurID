// Lectura de variables de entorno con un error claro si falta alguna (útil para Malory al desplegar)
export function leerVariable(nombre) {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(`Falta la variable de entorno ${nombre}`);
  }
  return valor;
}
