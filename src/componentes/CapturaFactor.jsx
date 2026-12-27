// Captura de un factor biométrico y entrega de sus características (nunca del puntaje)
import { useEffect, useRef, useState } from 'react';
import LienzoFirma from './LienzoFirma.jsx';
import { caracteristicasFirma } from '../biometria/firma.js';
import { caracteristicasVoz, grabarAudio, SEGUNDOS_GRABACION } from '../biometria/voz.js';

// face-api (≈ 1,3 MB) se carga solo cuando hace falta la cámara
const moduloRostro = () => import('../biometria/rostro.js');

const TEXTO_BOTON = { firma: 'Usar esta firma', rostro: 'Capturar rostro', voz: `Grabar ${SEGUNDOS_GRABACION} s de voz` };

export default function CapturaFactor({ factor, alCapturar, alFallarRostro, ocupado }) {
  const firma = useRef(null);
  const video = useRef(null);
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [estadoCamara, setEstadoCamara] = useState('');

  // Abre la cámara una sola vez; si el componente se desmonta antes (StrictMode lo hace en desarrollo),
  // se apaga ese flujo en lugar de reemplazar el del video, que dejaría a face-api esperando para siempre
  useEffect(() => {
    if (factor !== 'rostro') return undefined;
    let cancelado = false;
    let flujo;
    setEstadoCamara('Cargando modelos y cámara…');
    Promise.all([navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } }), moduloRostro().then((m) => m.cargarModelosRostro())])
      .then(async ([f]) => {
        if (cancelado) return f.getTracks().forEach((p) => p.stop());
        flujo = f;
        video.current.srcObject = f;
        await video.current.play();
        setEstadoCamara('');
      })
      .catch(() => { if (!cancelado) setEstadoCamara('No se pudo abrir la cámara. Revise los permisos del navegador.'); });
    return () => {
      cancelado = true;
      flujo?.getTracks().forEach((p) => p.stop());
    };
  }, [factor]);

  async function capturar() {
    setError('');
    setTrabajando(true);
    try {
      let caracteristicas;
      if (factor === 'firma') caracteristicas = caracteristicasFirma(firma.current.lienzo);
      else if (factor === 'rostro') caracteristicas = await (await moduloRostro()).caracteristicasRostro(video.current);
      else caracteristicas = caracteristicasVoz(await grabarAudio());
      await alCapturar(caracteristicas);
      if (factor === 'firma') firma.current.limpiar();
    } catch (e) {
      setError(e.message);
      if (factor === 'rostro' && e.sinRostro) await alFallarRostro?.();
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <div>
      {factor === 'firma' && (
        <>
          <LienzoFirma ref={firma} />
          <button type="button" className="boton blanco chico" style={{ marginTop: 10 }} onClick={() => firma.current.limpiar()}>Borrar</button>
        </>
      )}
      {factor === 'rostro' && (
        <>
          <video ref={video} className="video-camara" autoPlay muted playsInline />
          {estadoCamara && <div className="aviso info">{estadoCamara}</div>}
        </>
      )}
      {factor === 'voz' && (
        <div className="aviso info">Hable con naturalidad durante {SEGUNDOS_GRABACION} segundos. Se compara el tono y el timbre, no las palabras.</div>
      )}
      {error && <div className="aviso error">{error}</div>}
      <div className="acciones">
        <button type="button" className="boton azul" onClick={capturar} disabled={trabajando || ocupado || (factor === 'rostro' && Boolean(estadoCamara))}>
          {trabajando ? (factor === 'voz' ? 'Grabando…' : 'Procesando…') : TEXTO_BOTON[factor]}
        </button>
      </div>
    </div>
  );
}
