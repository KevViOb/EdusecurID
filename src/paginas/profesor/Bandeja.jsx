import BandejaAprobacion from '../../componentes/BandejaAprobacion.jsx';

// Profesor: aprueba con firma manuscrita + PIN → RSA A1 (pendiente → aprobado_profesor)
export default function BandejaProfesor() {
  return <BandejaAprobacion factor="firma" estadoQueApruebo="pendiente" titulo="Panel del Profesor" />;
}
