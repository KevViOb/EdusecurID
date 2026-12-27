// Auditor: umbrales biométricos con + y − (D6). Persisten en la base y cada cambio va a la bitácora.
import { useEffect, useState } from 'react';
import { supabase } from '../../servicios/supabase.js';
import { llamarApi } from '../../servicios/api.js';
import Aviso from '../../componentes/Aviso.jsx';

const NOMBRES = { firma: ['Firma', 'Profesor · RSA A1'], rostro: ['Rostro', 'Director · RSA A2'], voz: ['Voz', 'Auditor · RSA A3'] };

export default function Umbrales() {
  const [umbrales, setUmbrales] = useState([]);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState('');

  const cargar = () => supabase.from('configuracion_umbrales').select('factor, umbral, version, actualizado_en').order('factor')
    .then(({ data }) => setUmbrales(data ?? []));
  useEffect(() => { cargar(); }, []);

  async function ajustar(u, delta) {
    setError('');
    setOcupado(u.factor);
    try {
      await llamarApi('admin-ajustar-umbral', { cuerpo: { factor: u.factor, delta, version: u.version } });
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado('');
      cargar();
    }
  }

  return (
    <>
      <h1 className="titulo-pagina">Umbrales biométricos</h1>
      <p className="sub">Bajos para que la demo funcione por Teams (los del profesor eran 40/70/60). Pasos de 5 puntos, entre 10 y 95.</p>
      <Aviso tipo="error">{error}</Aviso>
      <div className="tablero">
        {umbrales.map((u) => (
          <div key={u.factor} className="caja panel" style={{ textAlign: 'center' }}>
            <h2>{NOMBRES[u.factor][0]}</h2>
            <div className="sub" style={{ margin: 0 }}>{NOMBRES[u.factor][1]}</div>
            <div style={{ fontSize: 64, fontWeight: 800, margin: '10px 0' }}>{Number(u.umbral)}%</div>
            <div className="acciones" style={{ justifyContent: 'center' }}>
              <button className="boton blanco" aria-label={`Bajar ${u.factor}`} disabled={ocupado === u.factor} onClick={() => ajustar(u, -5)}>−</button>
              <button className="boton" aria-label={`Subir ${u.factor}`} disabled={ocupado === u.factor} onClick={() => ajustar(u, 5)}>+</button>
            </div>
            <div className="sub" style={{ margin: '12px 0 0' }}>versión {u.version}</div>
          </div>
        ))}
      </div>
    </>
  );
}
