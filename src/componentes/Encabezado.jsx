import { NavLink, useNavigate } from 'react-router-dom';
import { useSesion } from '../servicios/sesion.jsx';

const ENLACES = {
  estudiante: [['/estudiante', 'Mis títulos']],
  profesor: [['/profesor', 'Bandeja']],
  director: [['/director', 'Bandeja'], ['/director/generar', 'Generar título']],
  auditor: [['/auditor/bitacora', 'Bitácora'], ['/auditor/usuarios', 'Usuarios'], ['/auditor/umbrales', 'Umbrales'], ['/auditor/titulos', 'Títulos']],
};

export default function Encabezado() {
  const { perfil, salir } = useSesion();
  const navegar = useNavigate();

  async function cerrarSesion() {
    await salir();
    navegar('/');
  }

  return (
    <header className="encabezado">
      <div className="caja logo"><img src="/logo-edusecurid.png" alt="EduSecurID" /></div>
      <nav className="navegacion">
        {ENLACES[perfil.rol].map(([ruta, texto]) => (
          <NavLink key={ruta} to={ruta} end className={({ isActive }) => (isActive ? 'activo' : '')}>{texto}</NavLink>
        ))}
        <NavLink to="/cuenta" className={({ isActive }) => (isActive ? 'activo' : '')}>Contraseña</NavLink>
      </nav>
      <div className="usuario">
        {perfil.nombre_completo}<small>{perfil.rol}</small>
        <button className="boton blanco chico" style={{ marginTop: 6 }} onClick={cerrarSesion}>Salir</button>
      </div>
    </header>
  );
}
