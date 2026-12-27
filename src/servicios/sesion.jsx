// Contexto de sesión: guarda la sesión de Supabase y el perfil (nombre y rol) del usuario
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const ContextoSesion = createContext(null);

async function cargarPerfil(usuarioId) {
  const { data, error } = await supabase.from('perfiles').select('usuario_id, nombre_completo, correo, rol')
    .eq('usuario_id', usuarioId).single();
  return error ? null : data;
}

export function ProveedorSesion({ children }) {
  const [perfil, setPerfil] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) setPerfil(await cargarPerfil(data.session.user.id));
      setCargando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === 'SIGNED_OUT') setPerfil(null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // La función login ya validó contraseña (y voz); aquí solo se instala la sesión emitida (T5)
  const iniciar = useCallback(async (sesion) => {
    const { data, error } = await supabase.auth.setSession({ access_token: sesion.access_token, refresh_token: sesion.refresh_token });
    if (error) throw error;
    const nuevo = await cargarPerfil(data.user.id);
    setPerfil(nuevo);
    return nuevo;
  }, []);

  const salir = useCallback(async () => {
    await supabase.auth.signOut();
    setPerfil(null);
  }, []);

  return <ContextoSesion.Provider value={{ perfil, cargando, iniciar, salir }}>{children}</ContextoSesion.Provider>;
}

export const useSesion = () => useContext(ContextoSesion);

export const INICIO_POR_ROL = {
  estudiante: '/estudiante',
  profesor: '/profesor',
  director: '/director',
  auditor: '/auditor/bitacora',
};
