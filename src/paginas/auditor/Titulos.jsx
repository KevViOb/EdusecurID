// Auditor: todos los títulos con sus aprobaciones; puede revocar con motivo (bloqueo optimista)
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { llamarApi } from '../../servicios/api.js';
import { listarTitulos, ETIQUETA_ESTADO, hashCorto } from '../../servicios/titulos.js';
import Aviso from '../../componentes/Aviso.jsx';

export default function TitulosAuditor() {
  const [titulos, setTitulos] = useState([]);
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });

  const cargar = () => listarTitulos().then(setTitulos).catch((e) => setMensaje({ tipo: 'error', texto: e.message }));
  useEffect(() => { cargar(); }, []);

  async function revocar(t) {
    const motivo = window.prompt(`Motivo de la revocación de ${t.contenido.numero}:`);
    if (!motivo || motivo.trim().length < 3) return;
    try {
      await llamarApi('admin-revocar-titulo', { cuerpo: { titulo_id: t.titulo_id, version: t.version, motivo } });
      setMensaje({ tipo: 'ok', texto: `${t.contenido.numero} revocado. La verificación pública ahora lo rechaza.` });
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e.message });
    }
    cargar();
  }

  return (
    <>
      <h1 className="titulo-pagina">Títulos</h1>
      <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
      <div className="desplazable">
        <table className="tabla">
          <thead><tr><th>N.º</th><th>Estudiante</th><th>Estado</th><th>Aprobaciones</th><th>SHA-512 del PDF</th><th></th></tr></thead>
          <tbody>
            {titulos.map((t) => (
              <tr key={t.titulo_id}>
                <td><b>{t.contenido.numero}</b><br /><small>v{t.version}</small></td>
                <td>{t.perfiles?.nombre_completo}</td>
                <td><span className={`etiqueta-estado e-${t.estado}`}>{ETIQUETA_ESTADO[t.estado]}</span></td>
                <td>{t.aprobaciones.map((a) => <div key={a.factor}>{a.factor}: {a.contingencia ? 'contingencia' : `${a.puntaje} %`}</div>)}</td>
                <td className="mono">{hashCorto(t.hash_sha512)}</td>
                <td><div className="acciones" style={{ marginTop: 0 }}>
                  <Link className="boton blanco chico" to={`/verificar/${t.codigo_qr}`}>Verificar</Link>
                  {t.estado !== 'revocado' && <button className="boton rojo chico" onClick={() => revocar(t)}>Revocar</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
