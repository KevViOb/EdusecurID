import { Link } from 'react-router-dom';
import BandejaAprobacion from '../../componentes/BandejaAprobacion.jsx';

// Director: aprueba con rostro + PIN → RSA A2 (aprobado_profesor → emitido)
export default function BandejaDirector() {
  return (
    <>
      <div className="acciones" style={{ justifyContent: 'flex-end', marginBottom: -40 }}>
        <Link className="boton azul" to="/director/generar">+ Generar título</Link>
      </div>
      <BandejaAprobacion factor="rostro" estadoQueApruebo="aprobado_profesor" titulo="Panel del Director" />
    </>
  );
}
