// Bandeja tipo tablero del diseño neobrutalista, compartida por Profesor y Director
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listarTitulos, leerMiLlave, hashCorto } from '../servicios/titulos.js';
import ModalAprobacion from './ModalAprobacion.jsx';
import Aviso from './Aviso.jsx';

const COLUMNAS = [
  ['pendiente', 'Esperando profesor'],
  ['aprobado_profesor', 'Esperando director'],
  ['emitido', 'Emitidos'],
  ['revocado', 'Revocados'],
];

export default function BandejaAprobacion({ factor, estadoQueApruebo, titulo }) {
  const [titulos, setTitulos] = useState([]);
  const [llave, setLlave] = useState(undefined);
  const [seleccionado, setSeleccionado] = useState(null);
  const [error, setError] = useState('');

  const recargar = useCallback(() => {
    listarTitulos().then(setTitulos).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    recargar();
    leerMiLlave(factor).then(setLlave).catch((e) => setError(e.message));
  }, [factor, recargar]);

  return (
    <>
      <h1 className="titulo-pagina">{titulo}</h1>
      <Aviso tipo="error">{error}</Aviso>
      {llave === null && <Aviso tipo="info">Antes de aprobar debe registrar su factor. <Link to="/registro-factor">Registrar ahora →</Link></Aviso>}
      <div className="tablero">
        {COLUMNAS.map(([estado, nombre]) => {
          const lista = titulos.filter((t) => t.estado === estado);
          const mia = estado === estadoQueApruebo;
          return (
            <div key={estado}>
              <div className="columna-titulo"><span>{mia ? 'Tu aprobación' : nombre}</span><span>{lista.length}</span></div>
              {lista.map((t) => (
                <div key={t.titulo_id} className={`caja tarjeta ${mia ? 'destacada' : ''}`}>
                  <b>{t.perfiles?.nombre_completo}</b>
                  <small>{t.contenido.numero} · {t.contenido.nombre_titulo.join(' ')}</small>
                  <div className="mono" style={{ marginTop: 6 }}>{hashCorto(t.hash_sha512)}</div>
                  {mia && llave && (
                    <div className="acciones">
                      <button className="boton chico" style={{ color: 'var(--tinta)' }} onClick={() => setSeleccionado(t)}>
                        Aprobar con {factor === 'firma' ? 'firma' : 'rostro'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {seleccionado && (
        <ModalAprobacion titulo={seleccionado} factor={factor} llave={llave}
          alCerrar={() => { setSeleccionado(null); recargar(); }}
          alTerminar={() => { setSeleccionado(null); recargar(); }} />
      )}
    </>
  );
}
