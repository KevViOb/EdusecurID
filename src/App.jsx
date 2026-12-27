import { Navigate, Route, Routes } from 'react-router-dom';
import { INICIO_POR_ROL, useSesion } from './servicios/sesion.jsx';
import Encabezado from './componentes/Encabezado.jsx';
import Login from './paginas/Login.jsx';
import CambiarContrasena from './paginas/CambiarContrasena.jsx';
import LoginVoz from './paginas/LoginVoz.jsx';
import RegistroFactores from './paginas/RegistroFactores.jsx';
import MisTitulos from './paginas/estudiante/MisTitulos.jsx';
import BandejaProfesor from './paginas/profesor/Bandeja.jsx';
import BandejaDirector from './paginas/director/Bandeja.jsx';
import GenerarTitulo from './paginas/director/GenerarTitulo.jsx';
import Bitacora from './paginas/auditor/Bitacora.jsx';
import Usuarios from './paginas/auditor/Usuarios.jsx';
import Umbrales from './paginas/auditor/Umbrales.jsx';
import TitulosAuditor from './paginas/auditor/Titulos.jsx';
import Verificar from './paginas/publica/Verificar.jsx';

// Solo deja pasar a los roles indicados; el resto vuelve al ingreso
function RutaProtegida({ roles, children }) {
  const { perfil, cargando } = useSesion();
  if (cargando) return <div className="contenedor">Cargando…</div>;
  if (!perfil) return <Navigate to="/" replace />;
  if (!roles.includes(perfil.rol)) return <Navigate to={INICIO_POR_ROL[perfil.rol]} replace />;
  return (
    <>
      <Encabezado />
      <main className="contenedor">{children}</main>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/cambiar-contrasena" element={<CambiarContrasena />} />
      <Route path="/ingreso-voz" element={<LoginVoz />} />
      <Route path="/verificar" element={<Verificar />} />
      <Route path="/verificar/:codigo" element={<Verificar />} />
      <Route path="/registro-factor" element={<RutaProtegida roles={['profesor', 'director', 'auditor']}><RegistroFactores /></RutaProtegida>} />
      <Route path="/estudiante" element={<RutaProtegida roles={['estudiante']}><MisTitulos /></RutaProtegida>} />
      <Route path="/profesor" element={<RutaProtegida roles={['profesor']}><BandejaProfesor /></RutaProtegida>} />
      <Route path="/director" element={<RutaProtegida roles={['director']}><BandejaDirector /></RutaProtegida>} />
      <Route path="/director/generar" element={<RutaProtegida roles={['director']}><GenerarTitulo /></RutaProtegida>} />
      <Route path="/auditor/bitacora" element={<RutaProtegida roles={['auditor']}><Bitacora /></RutaProtegida>} />
      <Route path="/auditor/usuarios" element={<RutaProtegida roles={['auditor']}><Usuarios /></RutaProtegida>} />
      <Route path="/auditor/umbrales" element={<RutaProtegida roles={['auditor']}><Umbrales /></RutaProtegida>} />
      <Route path="/auditor/titulos" element={<RutaProtegida roles={['auditor']}><TitulosAuditor /></RutaProtegida>} />
      <Route path="/cuenta" element={<RutaProtegida roles={['estudiante', 'profesor', 'director', 'auditor']}><CambiarContrasena conSesion /></RutaProtegida>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
