// Segundo paso del Auditor (D1): voz contra la plantilla + PIN que descifra la RSA A3 y firma el reto (T6)
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { llamarApi } from '../servicios/api.js';
import { INICIO_POR_ROL, useSesion } from '../servicios/sesion.jsx';
import { descifrarPrivada, pinValido } from '../cripto/pin.js';
import { firmarTexto, mensajeReto } from '../cripto/rsa.js';
import CapturaFactor from '../componentes/CapturaFactor.jsx';
import CampoPin from '../componentes/CampoPin.jsx';
import MedidorPuntaje from '../componentes/MedidorPuntaje.jsx';
import Aviso from '../componentes/Aviso.jsx';

export default function LoginVoz() {
  const { state } = useLocation();
  const { iniciar } = useSesion();
  const navegar = useNavigate();
  const [pin, setPin] = useState('');
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  if (!state?.reto_id) return <Navigate to="/" replace />;

  async function alCapturar(caracteristicas) {
    if (!pinValido(pin)) throw new Error('Escriba primero su PIN de firma (6 a 12 dígitos).');
    setError('');
    setOcupado(true);
    try {
      const privada = await descifrarPrivada(state.llave, pin);
      const firma = await firmarTexto(privada, mensajeReto(state.reto_id, state.reto));
      const r = await llamarApi('login-voz', {
        cuerpo: { presesion: state.presesion, reto_id: state.reto_id, caracteristicas, firma_rsa: firma }, conSesion: false,
      });
      setResultado({ puntaje: r.puntaje, umbral: r.umbral });
      const perfil = await iniciar(r.sesion);
      setTimeout(() => navegar(INICIO_POR_ROL[perfil.rol], { replace: true }), 1200);
    } catch (e) {
      if (e.detalle?.puntaje != null) setResultado({ puntaje: e.detalle.puntaje, umbral: e.detalle.umbral });
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="contenedor" style={{ display: 'grid', placeItems: 'center', minHeight: '90vh' }}>
      <div className="caja panel" style={{ maxWidth: 620, width: '100%' }}>
        <div className="caja logo" style={{ marginBottom: 18 }}><img src="/logo-edusecurid.png" alt="EduSecurID" /></div>
        <h2>Auditor: confirme con su voz</h2>
        <p className="sub" style={{ margin: '0 0 8px' }}>Paso 2 de 2. Su PIN descifra la llave RSA 1024 (A3) en este navegador y firma un reto de un solo uso que vence en 2 minutos.</p>
        <CampoPin valor={pin} alCambiar={setPin} />
        <div style={{ height: 14 }} />
        <CapturaFactor factor="voz" alCapturar={alCapturar} ocupado={ocupado} />
        <MedidorPuntaje {...(resultado ?? {})} />
        <Aviso tipo="error">{error}</Aviso>
        {resultado && resultado.puntaje >= resultado.umbral && !error && <Aviso tipo="ok">Voz y firma del reto verificadas. Entrando…</Aviso>}
        <button className="boton blanco chico" style={{ marginTop: 16 }} onClick={() => navegar('/')}>Volver al ingreso</button>
      </div>
    </div>
  );
}
