// PDF del título (plan §3.2): carta horizontal, una página, pdf-lib + qrcode.
// Se genera una sola vez al crear el título; después sus bytes ya no cambian (T2).
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import QRCode from 'qrcode';
import { RECURSOS_PDF } from './recursos-pdf.mjs';

const ANCHO = 792;
const ALTO = 612;
const ESCALA = ANCHO / 2200;            // las coordenadas de la maqueta están a 200 dpi
const ORO = rgb(212 / 255, 175 / 255, 106 / 255);
const ORO_CLARO = rgb(236 / 255, 206 / 255, 140 / 255);
const BLANCO = rgb(248 / 255, 248 / 255, 250 / 255);
const GRIS_AZUL = rgb(176 / 255, 190 / 255, 214 / 255);
const AZUL_QR = rgb(12 / 255, 28 / 255, 58 / 255);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

// datos: estudiante, grado, nombre_titulo[], competencias, fecha_emision (AAAA-MM-DD), numero,
// firmantes {profesor, director}, trazos {profesor, director} (PNG base64, opcional), url_verificacion,
// codigo_qr y hash_contenido
export async function generarPdfTitulo(datos) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Metadatos fijos: sin fecha de creación variable, el PDF depende solo de los datos
  pdf.setTitle(`Título ${datos.numero}`);
  pdf.setAuthor('EduSecurID');
  pdf.setProducer('EduSecurID');
  pdf.setCreator('EduSecurID');
  pdf.setCreationDate(new Date(`${datos.fecha_emision}T12:00:00Z`));
  pdf.setModificationDate(new Date(`${datos.fecha_emision}T12:00:00Z`));

  const fuentes = await cargarFuentes(pdf);
  const pagina = pdf.addPage([ANCHO, ALTO]);
  const fondo = await pdf.embedJpg(Buffer.from(RECURSOS_PDF.fondo, 'base64'));
  pagina.drawImage(fondo, { x: 0, y: 0, width: ANCHO, height: ALTO });

  dibujarCuerpo(pagina, fuentes, datos);
  dibujarFechaYNumero(pagina, fuentes, datos);
  await dibujarFirmas(pdf, pagina, fuentes, datos);
  dibujarQr(pagina, fuentes, datos);
  return pdf.save({ useObjectStreams: false });
}

export function formatearFecha(fechaIso) {
  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
}

async function cargarFuentes(pdf) {
  const incrustar = (clave) => pdf.embedFont(Buffer.from(RECURSOS_PDF[clave], 'base64'), { subset: true });
  return {
    nombre: await incrustar('fraunces600'),
    titulo: await incrustar('sora800'),
    etiqueta: await incrustar('sora600'),
    texto: await incrustar('jakarta400'),
    textoMedio: await incrustar('jakarta500'),
    valor: await incrustar('jakarta700'),
    codigo: await incrustar('plex600'),
    codigoFino: await incrustar('plex500'),
  };
}

// Convierte la y de la maqueta (desde arriba, a 200 dpi) a la y de PDF (desde abajo, en puntos)
function yPdf(yMaqueta, tamano) {
  return ALTO - yMaqueta * ESCALA - tamano * 0.8;
}

// Texto centrado; si no cabe en el ancho máximo, reduce el tamaño (nombres o títulos largos)
function textoCentrado(pagina, texto, fuente, tamano, yMaqueta, color, opciones = {}) {
  const { espaciado = 0, anchoMaximo = 640, xCentro = ANCHO / 2 } = opciones;
  let t = tamano;
  const medir = (s) => fuente.widthOfTextAtSize(texto, s) + espaciado * (texto.length - 1);
  while (medir(t) > anchoMaximo && t > 8) t -= 0.5;
  let x = xCentro - medir(t) / 2;
  const y = yPdf(yMaqueta, tamano);
  if (!espaciado) {
    pagina.drawText(texto, { x, y, size: t, font: fuente, color });
    return;
  }
  for (const letra of texto) {
    pagina.drawText(letra, { x, y, size: t, font: fuente, color });
    x += fuente.widthOfTextAtSize(letra, t) + espaciado;
  }
}

function dibujarCuerpo(pagina, f, datos) {
  const y = 445;
  textoCentrado(pagina, 'OTORGA A', f.etiqueta, 30 * ESCALA, y, ORO, { espaciado: 10 * ESCALA });
  textoCentrado(pagina, datos.estudiante, f.nombre, 92 * ESCALA, y + 52, BLANCO);
  textoCentrado(pagina, datos.grado, f.etiqueta, 40 * ESCALA, y + 200, ORO, { espaciado: 6 * ESCALA });
  const lineas = datos.nombre_titulo.slice(0, 2);
  lineas.forEach((linea, i) => {
    const desplazamiento = lineas.length === 1 ? 312 : 262 + i * 100;
    textoCentrado(pagina, linea, f.titulo, 84 * ESCALA, y + desplazamiento, BLANCO);
  });
  dibujarDivisor(pagina, y + 488);
  textoCentrado(pagina, datos.competencias, f.textoMedio, 36 * ESCALA, y + 522, ORO_CLARO);
}

function dibujarDivisor(pagina, yMaqueta) {
  const cx = ANCHO / 2;
  const y = ALTO - yMaqueta * ESCALA;
  const mitad = 260 * ESCALA;
  const hueco = 22 * ESCALA;
  const r = 11 * ESCALA;
  pagina.drawLine({ start: { x: cx - mitad, y }, end: { x: cx - hueco, y }, thickness: 1, color: ORO });
  pagina.drawLine({ start: { x: cx + hueco, y }, end: { x: cx + mitad, y }, thickness: 1, color: ORO });
  pagina.drawSvgPath(`M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`, { x: cx, y, color: ORO_CLARO });
}

function dibujarFechaYNumero(pagina, f, datos) {
  const yb = 1262;
  const x = 170 * ESCALA;
  pagina.drawText('FECHA DE EMISIÓN', { x, y: yPdf(yb + 20, 22 * ESCALA), size: 22 * ESCALA, font: f.etiqueta, color: ORO });
  pagina.drawText(formatearFecha(datos.fecha_emision), { x, y: yPdf(yb + 52, 30 * ESCALA), size: 30 * ESCALA, font: f.valor, color: BLANCO });
  pagina.drawText('N.º DE TÍTULO', { x, y: yPdf(yb + 118, 22 * ESCALA), size: 22 * ESCALA, font: f.etiqueta, color: ORO });
  pagina.drawText(datos.numero, { x, y: yPdf(yb + 150, 30 * ESCALA), size: 30 * ESCALA, font: f.valor, color: BLANCO });
}

async function dibujarFirmas(pdf, pagina, f, datos) {
  const yb = 1262;
  const bloques = [['profesor', 880], ['director', 1400]];
  for (const [cargo, cxMaqueta] of bloques) {
    const firmante = datos.firmantes[cargo];
    const cx = cxMaqueta * ESCALA;
    const trazo = datos.trazos?.[cargo];
    if (trazo) {
      const imagen = await pdf.embedPng(Buffer.from(trazo, 'base64'));
      const ancho = 330 * ESCALA;
      const alto = ancho * (imagen.height / imagen.width);
      pagina.drawImage(imagen, { x: cx - ancho / 2, y: ALTO - (yb + 62) * ESCALA, width: ancho, height: alto });
    }
    const yLinea = ALTO - (yb + 70) * ESCALA;
    pagina.drawLine({ start: { x: cx - 210 * ESCALA, y: yLinea }, end: { x: cx + 210 * ESCALA, y: yLinea }, thickness: 0.8, color: ORO });
    textoCentrado(pagina, firmante.nombre, f.etiqueta, 30 * ESCALA, yb + 86, BLANCO, { xCentro: cx, anchoMaximo: 150 });
    textoCentrado(pagina, firmante.cargo, f.textoMedio, 26 * ESCALA, yb + 128, ORO_CLARO, { xCentro: cx, anchoMaximo: 150 });
    textoCentrado(pagina, 'Firma digital RSA 1024 · SHA-512', f.texto, 21 * ESCALA, yb + 166, GRIS_AZUL, { xCentro: cx, anchoMaximo: 150 });
  }
}

// El QR se dibuja como vectores (módulos cuadrados), así se lee nítido a cualquier zoom
function dibujarQr(pagina, f, datos) {
  const qr = QRCode.create(datos.url_verificacion, { errorCorrectionLevel: 'M' });
  const modulos = qr.modules.size;
  const qx = 1800 * ESCALA, lado = 250 * ESCALA;
  const qyArriba = ALTO - 1205 * ESCALA;
  const borde = 10 * ESCALA;
  pagina.drawRectangle({ x: qx - borde, y: qyArriba - lado - borde, width: lado + 2 * borde, height: lado + 2 * borde,
    color: rgb(1, 1, 1), borderColor: ORO, borderWidth: 1 });
  const margen = 2;
  const celda = lado / (modulos + 2 * margen);
  for (let fila = 0; fila < modulos; fila++) {
    for (let col = 0; col < modulos; col++) {
      if (!qr.modules.get(fila, col)) continue;
      pagina.drawRectangle({ x: qx + (col + margen) * celda, y: qyArriba - (fila + margen + 1) * celda,
        width: celda + 0.02, height: celda + 0.02, color: AZUL_QR });
    }
  }
  const cx = qx + lado / 2;
  textoCentrado(pagina, `Verificar: ${datos.codigo_qr.slice(0, 8)}`, f.codigo, 23 * ESCALA, 1205 + 272, BLANCO, { xCentro: cx, anchoMaximo: 130 });
  const h = datos.hash_contenido;
  textoCentrado(pagina, `SHA-512 ${h.slice(0, 8)}…${h.slice(-6)}`, f.codigoFino, 21 * ESCALA, 1205 + 302, GRIS_AZUL, { xCentro: cx, anchoMaximo: 140 });
}
