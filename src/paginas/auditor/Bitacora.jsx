// Auditor: bitácora encadenada con SHA-512 (solo inserción) y verificación de la cadena completa
import { useEffect, useState } from 'react';
import { supabase } from '../../servicios/supabase.js';
import { llamarApi } from '../../servicios/api.js';
import Aviso from '../../componentes/Aviso.jsx';

const LIMITE = 300;

export default function Bitacora() {
  const [eventos, setEventos] = useState([]);
  const [nombres, setNombres] = useState({});
  const [verificacion, setVerificacion] = useState(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('');

  async function cargar() {
    const [{ data: ev, error: e1 }, { data: pf }] = await Promise.all([
      supabase.from('bitacora').select('*').order('evento_id', { ascending: false }).limit(LIMITE),
      supabase.from('perfiles').select('usuario_id, nombre_completo, rol'),
    ]);
    if (e1) return setError(e1.message);
    setEventos(ev);
    setNombres(Object.fromEntries((pf ?? []).map((p) => [p.usuario_id, `${p.nombre_completo} (${p.rol})`])));
  }

  useEffect(() => { cargar(); }, []);

  async function verificarCadena() {
    setVerificacion(null);
    try {
      setVerificacion(await llamarApi('admin-verificar-bitacora', { metodo: 'GET' }));
    } catch (e) {
      setError(e.message);
    }
  }

  const visibles = eventos.filter((e) => !filtro || e.accion.includes(filtro));
  const acciones = [...new Set(eventos.map((e) => e.accion))].sort();

  return (
    <>
      <h1 className="titulo-pagina">Bitácora</h1>
      <p className="sub">Cada evento guarda el SHA-512 del anterior. No se puede editar ni borrar: un trigger lo impide.</p>
      <div className="acciones" style={{ marginBottom: 18 }}>
        <button className="boton azul" onClick={verificarCadena}>Verificar cadena</button>
        <button className="boton blanco" onClick={cargar}>Recargar</button>
        <select className="campo" style={{ maxWidth: 260 }} value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar por acción">
          <option value="">Todas las acciones</option>
          {acciones.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      {verificacion && (verificacion.integra
        ? <Aviso tipo="ok">Cadena íntegra: todos los hashes SHA-512 coinciden.</Aviso>
        : <Aviso tipo="error">Cadena ROTA a partir del evento {verificacion.primer_evento_roto}.</Aviso>)}
      <Aviso tipo="error">{error}</Aviso>
      <div className="desplazable">
        <table className="tabla">
          <thead><tr><th>#</th><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th><th>Hash</th></tr></thead>
          <tbody>
            {visibles.map((e) => (
              <tr key={e.evento_id}>
                <td>{e.evento_id}</td>
                <td>{new Date(e.creado_en).toLocaleString('es-CR')}</td>
                <td>{nombres[e.usuario_id] ?? (e.usuario_id ? e.usuario_id.slice(0, 8) : 'sistema / visitante')}</td>
                <td><b>{e.accion}</b></td>
                <td className="mono">{JSON.stringify(e.detalle)}</td>
                <td className="mono">{e.hash_actual.slice(0, 16)}…</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
