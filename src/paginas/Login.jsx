// Ingreso con contraseña (S1). El rol lo define la cuenta; los recuadros solo explican qué pide cada rol.
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { llamarApi } from '../servicios/api.js';
import { INICIO_POR_ROL, useSesion } from '../servicios/sesion.jsx';
import Aviso from '../componentes/Aviso.jsx';

const ROLES = [['ESTUD.', 'contraseña'], ['PROF.', '+ firma'], ['DIREC.', '+ rostro'], ['AUDIT.', '+ voz']];

export default function Login() {
  const { perfil, cargando, iniciar } = useSesion();
  const navegar = useNavigate();
  const { state } = useLocation();
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Mientras se procesa el ingreso, la navegación la decide seguirPaso (registro de factor, voz, etc.)
  if (!cargando && perfil && !enviando) return <Navigate to={INICIO_POR_ROL[perfil.rol]} replace />;

  async function entrar(evento) {
    evento.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const r = await llamarApi('login', { cuerpo: { correo, contrasena }, conSesion: false });
      await seguirPaso(r);
    } catch (e) {
      setError(e.message);
      // Solo se libera en error: si se libera al tener éxito, la redirección por rol le gana a seguirPaso
      setEnviando(false);
    }
  }

  async function seguirPaso(r) {
    if (r.estado === 'cambiar_contrasena') return navegar('/cambiar-contrasena', { state: { presesion: r.presesion, nombre: r.perfil.nombre_completo } });
    if (r.estado === 'requiere_voz') return navegar('/ingreso-voz', { state: r });
    const nuevo = await iniciar(r.sesion);
    return navegar(r.requiere_registro ? '/registro-factor' : INICIO_POR_ROL[nuevo.rol]);
  }

  return (
    <div className="portada">
      <section>
        <div className="caja logo" style={{ marginBottom: 40 }}><img src="/logo-edusecurid.png" alt="EduSecurID" /></div>
        <h2 className="lema">Títulos que <span>nadie puede falsificar.</span></h2>
        <p className="lema-texto">Tres llaves RSA, tres factores biométricos y una bitácora que no se puede reescribir. Seguridad que se ve y se demuestra.</p>
        <div className="datos">
          <div className="caja"><b>3</b>RSA 1024</div>
          <div className="caja" style={{ background: 'var(--azul)', color: '#fff' }}><b>1.2M</b>iteraciones</div>
          <div className="caja" style={{ background: 'var(--verde)' }}><b>512</b>bits SHA</div>
        </div>
      </section>
      <form className="caja formulario-ingreso" onSubmit={entrar}>
        <h1>Entrar</h1>
        <div className="sub" style={{ margin: '4px 0 0' }}>Use el correo y la contraseña que le dio el Auditor.</div>
        <div className="roles" aria-hidden="true">{ROLES.map(([r, f]) => <div key={r}>{r}<small>{f}</small></div>)}</div>
        <label className="etiqueta" htmlFor="correo">Correo</label>
        <input id="correo" className="campo" type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="usuario@edusecurid.edu" />
        <label className="etiqueta" htmlFor="contrasena">Contraseña</label>
        <input id="contrasena" className="campo" type="password" autoComplete="current-password" required value={contrasena} onChange={(e) => setContrasena(e.target.value)} />
        {!error && <Aviso tipo="ok">{state?.aviso}</Aviso>}
        <Aviso tipo="error">{error}</Aviso>
        <button className="boton ancho" style={{ marginTop: 22 }} disabled={enviando}>{enviando ? 'VERIFICANDO…' : 'INICIAR SESIÓN →'}</button>
        <div className="letra-chica">Contraseña derivada con PBKDF2-SHA-512 · 1.200.000 iteraciones</div>
        <div className="letra-chica"><Link to="/verificar">Verificar un título →</Link></div>
      </form>
    </div>
  );
}
