// Aprobación de un título (D5, D6): biometría + PIN → firma RSA del mensaje del título.
// Tras 2 fallos biométricos se ofrece la contingencia con PIN + RSA, que queda marcada en la bitácora.
import { useState } from 'react';
import { llamarApi } from '../servicios/api.js';
import { hashCorto } from '../servicios/titulos.js';
import { descifrarPrivada, pinValido } from '../cripto/pin.js';
import { firmarTexto, mensajeTitulo } from '../cripto/rsa.js';
import CapturaFactor from './CapturaFactor.jsx';
import CampoPin from './CampoPin.jsx';
import MedidorPuntaje from './MedidorPuntaje.jsx';
import Aviso from './Aviso.jsx';

export default function ModalAprobacion({ titulo, factor, llave, alCerrar, alTerminar }) {
  const [pin, setPin] = useState('');
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [contingencia, setContingencia] = useState(false);

  async function firmarYEnviar(extra) {
    if (!pinValido(pin)) throw new Error('Escriba primero su PIN de firma.');
    setError('');
    setOcupado(true);
    try {
      const privada = await descifrarPrivada(llave, pin);
      const firma = await firmarTexto(privada, mensajeTitulo(titulo.titulo_id, titulo.hash_sha512));
      const r = await llamarApi('aprobar-titulo', {
        cuerpo: { titulo_id: titulo.titulo_id, version: titulo.version, llave_rsa_id: llave.llave_rsa_id, firma_rsa: firma, ...extra },
      });
      setResultado({ puntaje: r.puntaje, umbral: r.umbral, listo: true, estado: r.estado });
      setTimeout(alTerminar, 1600);
    } catch (e) {
      if (e.detalle?.puntaje != null) setResultado({ puntaje: e.detalle.puntaje, umbral: e.detalle.umbral });
      if (e.detalle?.contingencia_disponible) setContingencia(true);
      setError(e.codigo === 'CONFLICTO_VERSION' ? `${e.message} (bloqueo optimista: nadie aprueba dos veces)` : e.message);
      if (e.codigo === 'CONFLICTO_VERSION') setTimeout(alTerminar, 2500);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="fondo-modal" role="dialog" aria-modal="true">
      <div className="caja modal">
        <h2>Aprobar título de {titulo.perfiles?.nombre_completo}</h2>
        <div className="mono" style={{ marginBottom: 10 }}>SHA-512 del PDF: {hashCorto(titulo.hash_sha512)} · versión {titulo.version}</div>
        <CampoPin valor={pin} alCambiar={setPin} />
        <div style={{ height: 14 }} />
        <CapturaFactor factor={factor} alCapturar={(c) => firmarYEnviar({ caracteristicas: c })}
          alFallarRostro={() => firmarYEnviar({ captura_fallida: true }).catch((e) => setError(e.message))}
          ocupado={ocupado || resultado?.listo} />
        <MedidorPuntaje puntaje={resultado?.puntaje} umbral={resultado?.umbral} />
        <Aviso tipo="error">{error}</Aviso>
        {resultado?.listo && <Aviso tipo="ok">Firma RSA 1024 registrada. Nuevo estado: {resultado.estado}.</Aviso>}
        {contingencia && !resultado?.listo && (
          <Aviso tipo="info">
            Dos intentos biométricos fallaron. Puede aprobar por contingencia solo con PIN + firma RSA; quedará marcada en la bitácora.
            <div className="acciones"><button className="boton rojo chico" disabled={ocupado} onClick={() => firmarYEnviar({ contingencia: true }).catch((e) => setError(e.message))}>Aprobar por contingencia</button></div>
          </Aviso>
        )}
        <div className="acciones"><button className="boton blanco" onClick={alCerrar} disabled={ocupado}>Cerrar</button></div>
      </div>
    </div>
  );
}
