// Página pública de verificación (sin sesión). Todo se comprueba en el navegador del visitante:
// las dos firmas RSA 1024 sobre el SHA-512 del PDF, el SHA-512 del contenido impreso y, si arrastra el PDF, sus bytes.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { llamarApi } from '../../servicios/api.js';
import { verificarTexto, mensajeTitulo } from '../../cripto/rsa.js';
import { jsonCanonico, sha512Hex, textoABytes } from '../../cripto/sha512.js';
import { formatearFechaLarga } from './fechas.js';
import Aviso from '../../componentes/Aviso.jsx';

async function comprobar(datos) {
  const firmas = await Promise.all(datos.aprobaciones.map(async (a) => ({
    ...a, valida: await verificarTexto(a.llave_publica, mensajeTitulo(datos.titulo_id, datos.hash_sha512), a.firma_rsa),
  })));
  const hashContenido = await sha512Hex(textoABytes(jsonCanonico({ codigo_qr: datos.codigo_qr, contenido: datos.contenido })));
  return { firmas, hashContenido };
}

export default function Verificar() {
  const { codigo } = useParams();
  const navegar = useNavigate();
  const [datos, setDatos] = useState(null);
  const [chequeo, setChequeo] = useState(null);
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState('');
  const [codigoManual, setCodigoManual] = useState('');
  const [encima, setEncima] = useState(false);

  useEffect(() => {
    if (!codigo) return;
    setDatos(null); setChequeo(null); setArchivo(null); setError('');
    llamarApi(`verificar?codigo=${encodeURIComponent(codigo)}`, { metodo: 'GET', conSesion: false })
      .then(async (d) => { setDatos(d); setChequeo(await comprobar(d)); })
      .catch((e) => setError(e.message));
  }, [codigo]);

  async function revisarPdf(lista) {
    const pdf = lista?.[0];
    if (!pdf) return;
    const hash = await sha512Hex(await pdf.arrayBuffer());
    setArchivo({ nombre: pdf.name, hash, coincide: hash === datos.hash_sha512 });
  }

  const firmasOk = chequeo && chequeo.firmas.length === 2 && chequeo.firmas.every((f) => f.valida);
  const valido = datos?.estado === 'emitido' && firmasOk && (!archivo || archivo.coincide);

  return (
    <div className="contenedor" style={{ maxWidth: 860 }}>
      <div className="caja logo" style={{ marginBottom: 22 }}><Link to="/"><img src="/logo-edusecurid.png" alt="EduSecurID" /></Link></div>
      <h1 className="titulo-pagina">Verificación de título</h1>

      {!codigo && (
        <form className="caja panel" onSubmit={(e) => { e.preventDefault(); navegar(`/verificar/${codigoManual.trim()}`); }}>
          <label className="etiqueta" htmlFor="codigo">Código del QR (22 caracteres)</label>
          <input id="codigo" className="campo" required value={codigoManual} onChange={(e) => setCodigoManual(e.target.value)} />
          <button className="boton" style={{ marginTop: 16 }}>Verificar</button>
        </form>
      )}

      <Aviso tipo="error">{error}</Aviso>
      {datos && chequeo && (
        <>
          <div className={`caja veredicto ${valido ? 'valido' : 'rechazado'}`}>
            {valido ? '✓ TÍTULO VÁLIDO' : '✗ RECHAZADO'}
            <div style={{ fontSize: 14, fontWeight: 600, marginTop: 6 }}>{motivo(datos, firmasOk, archivo)}</div>
          </div>

          <div className="caja panel" style={{ marginTop: 24 }}>
            <h2>{datos.contenido.estudiante}</h2>
            <div><b>{datos.contenido.grado}</b> · {datos.contenido.nombre_titulo.join(' ')}</div>
            <div className="sub" style={{ margin: '6px 0 12px' }}>{datos.contenido.numero} · emitido el {formatearFechaLarga(datos.contenido.fecha_emision)}</div>
            <div className="chequeo"><span>Estado</span><span className={`etiqueta-estado e-${datos.estado}`}>{datos.estado}</span></div>
            {chequeo.firmas.map((f) => (
              <div className="chequeo" key={f.factor}>
                <span>Firma RSA 1024 del {f.rol} ({f.nombre}){f.contingencia ? ' · contingencia' : ''}</span>
                <b>{f.valida ? '✓ válida' : '✗ inválida'}</b>
              </div>
            ))}
            {chequeo.firmas.length < 2 && <div className="chequeo"><span>Firmas requeridas</span><b>{chequeo.firmas.length} de 2</b></div>}
            <div className="chequeo"><span>SHA-512 del contenido impreso</span><span className="mono">{chequeo.hashContenido.slice(0, 8)}…{chequeo.hashContenido.slice(-6)}</span></div>
            <div className="chequeo"><span>SHA-512 del PDF firmado</span><span className="mono">{datos.hash_sha512.slice(0, 16)}…</span></div>
          </div>

          <div className={`zona-arrastre ${encima ? 'encima' : ''}`} style={{ marginTop: 24 }}
            onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
            onDrop={(e) => { e.preventDefault(); setEncima(false); revisarPdf(e.dataTransfer.files); }}
            onClick={() => document.getElementById('subir-pdf').click()}>
            Arrastre aquí el PDF del título (o toque para elegirlo) y se comparará byte a byte con el SHA-512 firmado
            <input id="subir-pdf" type="file" accept="application/pdf" hidden onChange={(e) => revisarPdf(e.target.files)} />
          </div>
          {archivo && (
            <Aviso tipo={archivo.coincide ? 'ok' : 'error'}>
              {archivo.nombre}: {archivo.coincide ? 'el SHA-512 coincide, el archivo es el original.' : 'el SHA-512 NO coincide: el PDF fue alterado.'}
              <div className="mono">{archivo.hash}</div>
            </Aviso>
          )}
        </>
      )}
    </div>
  );
}

function motivo(datos, firmasOk, archivo) {
  if (datos.estado === 'revocado') return 'El título fue revocado por la institución.';
  if (datos.estado !== 'emitido') return 'El título todavía no tiene las dos aprobaciones.';
  if (!firmasOk) return 'Alguna firma digital no corresponde al título.';
  if (archivo && !archivo.coincide) return 'El PDF presentado fue modificado.';
  return 'Dos firmas RSA 1024 válidas sobre el SHA-512 del PDF.';
}
