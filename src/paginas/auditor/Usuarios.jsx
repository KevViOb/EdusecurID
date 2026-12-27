// Auditor: crea usuarios por rol (contraseña temporal visible una vez), recupera contraseñas y desbloquea
import { useEffect, useState } from 'react';
import { supabase } from '../../servicios/supabase.js';
import { llamarApi } from '../../servicios/api.js';
import Aviso from '../../componentes/Aviso.jsx';

const VACIO = { nombre_completo: '', correo: '', rol: 'estudiante', cedula: '', telefono: '' };

export default function Usuarios() {
  const [usuarios, setUsuarios] = useState([]);
  const [formulario, setFormulario] = useState(VACIO);
  const [temporal, setTemporal] = useState(null);
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [enviando, setEnviando] = useState(false);

  const cargar = () => supabase.from('perfiles').select('usuario_id, nombre_completo, correo, rol, creado_en')
    .order('creado_en', { ascending: false }).then(({ data }) => setUsuarios(data ?? []));
  useEffect(() => { cargar(); }, []);

  const cambiar = (campo) => (e) => setFormulario({ ...formulario, [campo]: e.target.value });

  async function crear(evento) {
    evento.preventDefault();
    setEnviando(true);
    setMensaje({ tipo: '', texto: '' });
    try {
      const r = await llamarApi('admin-crear-usuario', { cuerpo: formulario });
      setTemporal({ correo: formulario.correo, clave: r.contrasena_temporal, accion: 'creado' });
      setFormulario(VACIO);
      cargar();
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e.message });
    } finally {
      setEnviando(false);
    }
  }

  async function recuperar(u) {
    try {
      const r = await llamarApi('admin-recuperar-contrasena', { cuerpo: { usuario_id: u.usuario_id } });
      setTemporal({ correo: u.correo, clave: r.contrasena_temporal, accion: 'recuperado' });
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e.message });
    }
  }

  async function desbloquear(u) {
    try {
      await llamarApi('admin-desbloquear', { cuerpo: { usuario_id: u.usuario_id } });
      setMensaje({ tipo: 'ok', texto: `${u.nombre_completo} quedó desbloqueado.` });
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e.message });
    }
  }

  return (
    <>
      <h1 className="titulo-pagina">Usuarios</h1>
      {temporal && (
        <div className="caja panel" style={{ background: 'var(--amarillo)', marginBottom: 24 }}>
          <h2>Contraseña temporal ({temporal.accion})</h2>
          <div>Usuario: <b>{temporal.correo}</b></div>
          <div className="puntaje mono" style={{ fontSize: 26, margin: '8px 0' }}>{temporal.clave}</div>
          <div className="sub" style={{ margin: 0, color: 'var(--tinta)' }}>Se muestra solo esta vez. En el primer ingreso el sistema obliga a cambiarla.</div>
          <div className="acciones"><button className="boton blanco chico" onClick={() => setTemporal(null)}>Ya la entregué</button></div>
        </div>
      )}
      <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
      <div className="rejilla-2">
        <form className="caja panel" onSubmit={crear}>
          <h2>Crear usuario</h2>
          <label className="etiqueta" htmlFor="nombre">Nombre completo</label>
          <input id="nombre" className="campo" required minLength={3} value={formulario.nombre_completo} onChange={cambiar('nombre_completo')} />
          <label className="etiqueta" htmlFor="correo-nuevo">Correo</label>
          <input id="correo-nuevo" className="campo" type="email" required value={formulario.correo} onChange={cambiar('correo')} />
          <label className="etiqueta" htmlFor="rol">Rol</label>
          <select id="rol" className="campo" value={formulario.rol} onChange={cambiar('rol')}>
            <option value="estudiante">Estudiante</option><option value="profesor">Profesor</option>
            <option value="director">Director</option><option value="auditor">Auditor</option>
          </select>
          <label className="etiqueta" htmlFor="cedula">Cédula (opcional, se cifra)</label>
          <input id="cedula" className="campo" value={formulario.cedula} onChange={cambiar('cedula')} />
          <label className="etiqueta" htmlFor="telefono">Teléfono (opcional, se cifra)</label>
          <input id="telefono" className="campo" value={formulario.telefono} onChange={cambiar('telefono')} />
          <button className="boton ancho" style={{ marginTop: 20 }} disabled={enviando}>{enviando ? 'CREANDO…' : 'CREAR CON CONTRASEÑA TEMPORAL'}</button>
        </form>
        <div className="desplazable">
          <table className="tabla">
            <thead><tr><th>Nombre</th><th>Rol</th><th>Acciones</th></tr></thead>
            <tbody>
              {usuarios.map((u) => (
                <tr key={u.usuario_id}>
                  <td><b>{u.nombre_completo}</b><br /><small>{u.correo}</small></td>
                  <td>{u.rol}</td>
                  <td><div className="acciones" style={{ marginTop: 0 }}>
                    <button className="boton chico" onClick={() => recuperar(u)}>Recuperar</button>
                    <button className="boton blanco chico" onClick={() => desbloquear(u)}>Desbloquear</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
