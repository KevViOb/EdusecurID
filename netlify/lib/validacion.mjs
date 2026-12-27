// Esquemas zod de las entradas de cada función. Todo lo que llega del navegador se valida aquí.
import { z } from 'zod';
import { ErrorApi } from './respuestas.mjs';
import { DIMENSIONES } from './biometria.mjs';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export const correo = z.string().trim().toLowerCase().email().max(120);
export const uuid = z.string().uuid();
export const textoBase64 = (min, max) => z.string().regex(BASE64).min(min).max(max);
export const factor = z.enum(['firma', 'rostro', 'voz']);

// Características biométricas que extrae el navegador (nunca el puntaje)
export const caracteristicasFirma = z.array(z.union([z.literal(0), z.literal(1)])).length(DIMENSIONES.firma);
export const caracteristicasRostro = z.array(z.number().finite().min(-2).max(2)).length(DIMENSIONES.rostro);
export const caracteristicasVoz = z.array(z.number().finite().min(-1e4).max(1e4)).length(DIMENSIONES.voz);

export const esquemaCaracteristicas = {
  firma: caracteristicasFirma,
  rostro: caracteristicasRostro,
  voz: caracteristicasVoz,
};

// Firma RSA de 1024 bits = 128 bytes = 172 caracteres en base64
export const firmaRsa = z.string().regex(BASE64).length(172);

export const esquemas = {
  login: z.object({ correo, contrasena: z.string().min(1).max(200) }),
  loginVoz: z.object({
    presesion: z.string().max(1000),
    reto_id: uuid,
    caracteristicas: caracteristicasVoz,
    firma_rsa: firmaRsa,
  }),
  cambiarContrasena: z.object({
    presesion: z.string().max(1000).optional(),
    actual: z.string().min(1).max(200),
    nueva: z.string().min(12).max(200),
  }),
  registrarFactor: z.object({
    factor,
    capturas: z.array(z.array(z.number().finite())).length(3),
    llave_publica: textoBase64(200, 400),
    privada_cifrada: textoBase64(100, 2000),
    nonce_aes_gcm: textoBase64(16, 16),
    sal_pin: textoBase64(24, 64),
    iteraciones_pin: z.number().int().min(1200000).max(10000000),
  }),
  crearTitulo: z.object({
    usuario_id: uuid,
    plantilla_titulo_id: uuid,
    // Fecha real del calendario (no 2026-02-30) y en un rango razonable
    fecha_emision: z.iso.date().refine((f) => f >= '2000-01-01' && f <= '2100-12-31', 'Fecha fuera de rango'),
  }),
  aprobarTitulo: z.object({
    titulo_id: uuid,
    version: z.number().int().min(1),
    llave_rsa_id: uuid,
    firma_rsa: firmaRsa,
    contingencia: z.boolean().default(false),
    captura_fallida: z.boolean().default(false),
    caracteristicas: z.array(z.number().finite()).optional(),
  }),
  crearUsuario: z.object({
    nombre_completo: z.string().trim().min(3).max(120),
    correo,
    rol: z.enum(['estudiante', 'profesor', 'director', 'auditor']),
    cedula: z.string().trim().max(30).optional().default(''),
    telefono: z.string().trim().max(30).optional().default(''),
  }),
  soloUsuario: z.object({ usuario_id: uuid }),
  ajustarUmbral: z.object({ factor, delta: z.union([z.literal(5), z.literal(-5)]), version: z.number().int().min(1) }),
  revocarTitulo: z.object({ titulo_id: uuid, version: z.number().int().min(1), motivo: z.string().trim().min(3).max(200) }),
  codigoQr: z.string().regex(BASE64URL).length(22),
};

// Lee el cuerpo JSON y lo valida; un cuerpo mal formado es un 400, no un 500
export async function leerCuerpo(req, esquema) {
  let datos;
  try {
    datos = await req.json();
  } catch {
    throw new ErrorApi(400, 'CUERPO_INVALIDO', 'El cuerpo de la petición no es JSON válido.');
  }
  const resultado = esquema.safeParse(datos);
  if (!resultado.success) {
    const campos = resultado.error.issues.map((i) => i.path.join('.') || '(cuerpo)');
    throw new ErrorApi(400, 'DATOS_INVALIDOS', 'Hay datos con formato incorrecto.', { campos: [...new Set(campos)] });
  }
  return resultado.data;
}
