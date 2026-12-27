// Estudiante: ve sus títulos y descarga el PDF cuando ya tiene las dos aprobaciones
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { descargarApi } from '../../servicios/api.js';
import { listarTitulos, ETIQUETA_ESTADO, hashCorto } from '../../servicios/titulos.js';
import Aviso from '../../componentes/Aviso.jsx';

const PASOS = { pendiente: 1, aprobado_profesor: 2, emitido: 3, revocado: 0 };

export default function MisTitulos() {
  const [titulos, setTitulos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const cargar = () => listarTitulos().then(setTitulos).catch((e) => setError(e.message));
    cargar();
    const intervalo = setInterval(cargar, 10000);    // así ve en vivo cuando lo aprueban
    return () => clearInterval(intervalo);
  }, []);

  async function descargar(t) {
    setError('');
    try {
      const pdf = await descargarApi(`descargar-titulo?titulo_id=${t.titulo_id}`);
      const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `titulo-${t.contenido.numero}.pdf`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <h1 className="titulo-pagina">Mis títulos</h1>
      <Aviso tipo="error">{error}</Aviso>
      {titulos?.length === 0 && <Aviso tipo="info">Todavía no tiene títulos. Cuando el Director genere el suyo aparecerá aquí.</Aviso>}
      <div className="rejilla-2">
        {titulos?.map((t) => (
          <div key={t.titulo_id} className="caja panel">
            <span className={`etiqueta-estado e-${t.estado}`}>{ETIQUETA_ESTADO[t.estado]}</span>
            <h2 style={{ marginTop: 12 }}>{t.contenido.nombre_titulo.join(' ')}</h2>
            <div className="sub" style={{ margin: 0 }}>{t.contenido.numero} · {t.contenido.fecha_emision}</div>
            <div className="miniaturas">
              <span className={PASOS[t.estado] >= 2 ? 'lista' : ''}>Profesor {PASOS[t.estado] >= 2 ? '✓' : '…'}</span>
              <span className={PASOS[t.estado] >= 3 ? 'lista' : ''}>Director {PASOS[t.estado] >= 3 ? '✓' : '…'}</span>
            </div>
            <div className="mono" style={{ marginTop: 10 }}>SHA-512 {hashCorto(t.hash_sha512)}</div>
            <div className="acciones">
              <button className="boton" disabled={t.estado !== 'emitido'} onClick={() => descargar(t)}>Descargar PDF</button>
              {t.estado !== 'pendiente' && <Link className="boton blanco" to={`/verificar/${t.codigo_qr}`}>Verificar</Link>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
