// Director: genera el título desde la plantilla. El servidor crea el PDF con QR, su SHA-512 y el .esid.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../servicios/supabase.js';
import { llamarApi } from '../../servicios/api.js';
import Aviso from '../../componentes/Aviso.jsx';

const hoy = () => new Date().toLocaleDateString('en-CA');

export default function GenerarTitulo() {
  const [estudiantes, setEstudiantes] = useState([]);
  const [plantillas, setPlantillas] = useState([]);
  const [usuarioId, setUsuarioId] = useState('');
  const [plantillaId, setPlantillaId] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    supabase.from('perfiles').select('usuario_id, nombre_completo, correo').eq('rol', 'estudiante').order('creado_en', { ascending: false })
      .then(({ data }) => setEstudiantes(data ?? []));
    supabase.from('plantillas_titulo').select('plantilla_titulo_id, nombre, contenido_base')
      .then(({ data }) => { setPlantillas(data ?? []); if (data?.[0]) setPlantillaId(data[0].plantilla_titulo_id); });
  }, []);

  const plantilla = plantillas.find((p) => p.plantilla_titulo_id === plantillaId);

  async function generar(evento) {
    evento.preventDefault();
    setError('');
    setResultado(null);
    setEnviando(true);
    try {
      setResultado(await llamarApi('crear-titulo', { cuerpo: { usuario_id: usuarioId, plantilla_titulo_id: plantillaId, fecha_emision: fecha } }));
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <h1 className="titulo-pagina">Generar título</h1>
      <div className="rejilla-2">
        <form className="caja panel" onSubmit={generar}>
          <h2>Datos a firmar</h2>
          <label className="etiqueta" htmlFor="estudiante">Estudiante</label>
          <select id="estudiante" className="campo" required value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            <option value="">Elija un estudiante…</option>
            {estudiantes.map((e) => <option key={e.usuario_id} value={e.usuario_id}>{e.nombre_completo} · {e.correo}</option>)}
          </select>
          <label className="etiqueta" htmlFor="plantilla">Plantilla</label>
          <select id="plantilla" className="campo" required value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)}>
            {plantillas.map((p) => <option key={p.plantilla_titulo_id} value={p.plantilla_titulo_id}>{p.nombre}</option>)}
          </select>
          <label className="etiqueta" htmlFor="fecha">Fecha de emisión</label>
          <input id="fecha" className="campo" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
          <Aviso tipo="error">{error}</Aviso>
          <button className="boton ancho" style={{ marginTop: 20 }} disabled={enviando}>{enviando ? 'GENERANDO PDF…' : 'GENERAR TÍTULO'}</button>
        </form>
        <div>
          {plantilla && (
            <div className="caja panel" style={{ marginBottom: 24 }}>
              <h2>Plantilla</h2>
              <div><b>{plantilla.contenido_base.grado}</b></div>
              <div>{plantilla.contenido_base.nombre_titulo.join(' ')}</div>
              <div className="sub" style={{ margin: '6px 0 0' }}>{plantilla.contenido_base.competencias}</div>
              <div className="sub" style={{ margin: '6px 0 0' }}>Firman: {plantilla.contenido_base.firmantes.profesor.nombre} y {plantilla.contenido_base.firmantes.director.nombre}</div>
            </div>
          )}
          {resultado && (
            <div className="caja panel" style={{ background: 'var(--amarillo)' }}>
              <h2>Integridad</h2>
              <div><b>{resultado.numero}</b> · estado <span className="etiqueta-estado e-pendiente">pendiente</span></div>
              <div className="mono" style={{ marginTop: 10 }}>SHA-512 del PDF<br />{resultado.hash_sha512}</div>
              <div className="sub" style={{ margin: '10px 0 0', color: 'var(--tinta)' }}>El PDF quedó cifrado como .esid. Ahora lo aprueba el Profesor con su firma.</div>
              <div className="acciones"><Link className="boton blanco chico" to="/director">Ir a la bandeja</Link></div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
