// Cambio de contraseña: obligatorio con la temporal (pre-sesión) o voluntario con sesión abierta
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { llamarApi } from '../servicios/api.js';
import Aviso from '../componentes/Aviso.jsx';

const REGLAS = 'Mínimo 12 caracteres, con mayúscula, minúscula, número y símbolo.';

export default function CambiarContrasena({ conSesion = false }) {
  const { state } = useLocation();
  const navegar = useNavigate();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [enviando, setEnviando] = useState(false);

  if (!conSesion && !state?.presesion) return <Navigate to="/" replace />;

  async function guardar(evento) {
    evento.preventDefault();
    if (nueva !== repetida) return setMensaje({ tipo: 'error', texto: 'Las dos contraseñas nuevas no coinciden.' });
    setEnviando(true);
    try {
      await llamarApi('cambiar-contrasena', { cuerpo: { presesion: state?.presesion, actual, nueva }, conSesion });
      if (conSesion) {
        setMensaje({ tipo: 'ok', texto: 'Contraseña actualizada.' });
        setActual(''); setNueva(''); setRepetida('');
      } else {
        navegar('/', { replace: true, state: { aviso: 'Contraseña cambiada. Ingrese con la nueva.' } });
      }
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e.message });
    } finally {
      setEnviando(false);
    }
  }

  const formulario = (
    <form className="caja panel" style={{ maxWidth: 520 }} onSubmit={guardar}>
      <h2>{conSesion ? 'Cambiar contraseña' : `Hola, ${state.nombre}. Cree su contraseña`}</h2>
      {!conSesion && <Aviso tipo="info">Su contraseña es temporal. Debe cambiarla antes de seguir (tiene 3 minutos).</Aviso>}
      <label className="etiqueta" htmlFor="actual">{conSesion ? 'Contraseña actual' : 'Contraseña temporal'}</label>
      <input id="actual" className="campo" type="password" autoComplete="current-password" required value={actual} onChange={(e) => setActual(e.target.value)} />
      <label className="etiqueta" htmlFor="nueva">Contraseña nueva</label>
      <input id="nueva" className="campo" type="password" autoComplete="new-password" required minLength={12} value={nueva} onChange={(e) => setNueva(e.target.value)} />
      <label className="etiqueta" htmlFor="repetida">Repita la nueva</label>
      <input id="repetida" className="campo" type="password" autoComplete="new-password" required value={repetida} onChange={(e) => setRepetida(e.target.value)} />
      <div className="sub" style={{ margin: '10px 0 0' }}>{REGLAS}</div>
      <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
      <button className="boton ancho" style={{ marginTop: 18 }} disabled={enviando}>{enviando ? 'GUARDANDO…' : 'GUARDAR CONTRASEÑA'}</button>
    </form>
  );

  if (conSesion) return <><h1 className="titulo-pagina">Mi contraseña</h1>{formulario}</>;
  return <div className="contenedor" style={{ display: 'grid', placeItems: 'center', minHeight: '90vh' }}>{formulario}</div>;
}
