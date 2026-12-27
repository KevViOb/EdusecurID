// Registro único del factor biométrico, el PIN y el par RSA 1024 (D1). Profesor: firma · Director: rostro · Auditor: voz
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { llamarApi } from '../servicios/api.js';
import { supabase } from '../servicios/supabase.js';
import { INICIO_POR_ROL, useSesion } from '../servicios/sesion.jsx';
import { cifrarPrivada, pinValido } from '../cripto/pin.js';
import { generarParRsa } from '../cripto/rsa.js';
import CapturaFactor from '../componentes/CapturaFactor.jsx';
import CampoPin from '../componentes/CampoPin.jsx';
import Aviso from '../componentes/Aviso.jsx';

const FACTOR_POR_ROL = { profesor: 'firma', director: 'rostro', auditor: 'voz' };
const NOMBRE_FACTOR = { firma: 'firma manuscrita', rostro: 'rostro', voz: 'voz' };
const CAPTURAS = 3;

export default function RegistroFactores() {
  const { perfil } = useSesion();
  const navegar = useNavigate();
  const factor = FACTOR_POR_ROL[perfil.rol];
  const [capturas, setCapturas] = useState([]);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [guardando, setGuardando] = useState(false);
  const [yaRegistrado, setYaRegistrado] = useState(false);

  useEffect(() => {
    supabase.from('llaves_rsa').select('llave_rsa_id').eq('factor', factor).then(({ data }) => setYaRegistrado(Boolean(data?.length)));
  }, [factor]);

  async function agregarCaptura(caracteristicas) {
    setCapturas((previas) => (previas.length < CAPTURAS ? [...previas, caracteristicas] : previas));
  }

  async function guardar() {
    if (!pinValido(pin)) return setMensaje({ tipo: 'error', texto: 'El PIN debe tener de 6 a 12 dígitos.' });
    if (pin !== pin2) return setMensaje({ tipo: 'error', texto: 'Los dos PIN no coinciden.' });
    setGuardando(true);
    setMensaje({ tipo: 'info', texto: 'Generando su par RSA 1024 y cifrando la llave privada con su PIN (1.200.000 iteraciones)…' });
    try {
      const par = await generarParRsa();
      const cifrada = await cifrarPrivada(par.pkcs8, pin);
      await llamarApi('registrar-factor', { cuerpo: { factor, capturas, llave_publica: par.publicaBase64, ...cifrada } });
      setMensaje({ tipo: 'ok', texto: 'Registro completo. Su llave privada quedó cifrada: sin su PIN nadie puede usarla.' });
      setTimeout(() => navegar(INICIO_POR_ROL[perfil.rol], { replace: true }), 1500);
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e.message });
    } finally {
      setGuardando(false);
    }
  }

  if (yaRegistrado) {
    return (
      <>
        <h1 className="titulo-pagina">Registro de {NOMBRE_FACTOR[factor]}</h1>
        <Aviso tipo="ok">Su {NOMBRE_FACTOR[factor]}, su PIN y su llave RSA ya están registrados. Por seguridad no se pueden reemplazar.</Aviso>
      </>
    );
  }

  return (
    <>
      <h1 className="titulo-pagina">Registro de {NOMBRE_FACTOR[factor]}</h1>
      <p className="sub">Se hace una sola vez. Capture {CAPTURAS} muestras, elija su PIN de firma y el navegador generará su par RSA 1024.</p>
      <div className="rejilla-2">
        <div className="caja panel">
          <h2>1. Muestras de {NOMBRE_FACTOR[factor]}</h2>
          <div className="miniaturas">
            {Array.from({ length: CAPTURAS }, (_, i) => <span key={i} className={i < capturas.length ? 'lista' : ''}>Muestra {i + 1}{i < capturas.length ? ' ✓' : ''}</span>)}
          </div>
          <div style={{ height: 14 }} />
          {capturas.length < CAPTURAS
            ? <CapturaFactor factor={factor} alCapturar={agregarCaptura} />
            : <Aviso tipo="ok">Tres muestras listas. <button className="boton blanco chico" onClick={() => setCapturas([])}>Repetir</button></Aviso>}
        </div>
        <div className="caja panel">
          <h2>2. PIN de firma</h2>
          <p className="sub" style={{ margin: 0 }}>El PIN nunca sale de este navegador. Si lo olvida, su llave no se puede recuperar.</p>
          <CampoPin valor={pin} alCambiar={setPin} />
          <CampoPin valor={pin2} alCambiar={setPin2} etiqueta="Repita el PIN" id="pin2" />
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
          <button className="boton ancho" style={{ marginTop: 20 }} disabled={guardando || capturas.length < CAPTURAS} onClick={guardar}>
            {guardando ? 'REGISTRANDO…' : 'GENERAR LLAVES Y REGISTRAR'}
          </button>
        </div>
      </div>
    </>
  );
}
