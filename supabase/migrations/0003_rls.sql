-- EduSecurID · 0003 · RLS por rol (plan técnico §2.3)
-- El navegador solo lee; toda escritura pasa por funciones de Netlify con la clave secreta.

alter table public.perfiles               enable row level security;
alter table public.credenciales           enable row level security;
alter table public.plantillas_biometricas enable row level security;
alter table public.llaves_rsa             enable row level security;
alter table public.retos_ingreso          enable row level security;
alter table public.plantillas_titulo      enable row level security;
alter table public.titulos                enable row level security;
alter table public.aprobaciones           enable row level security;
alter table public.configuracion_umbrales enable row level security;
alter table public.bitacora               enable row level security;
alter table public.sesiones_emitidas      enable row level security;

-- Todas las políticas usan uid_sesion() en lugar de public.uid_sesion(): solo valen las sesiones emitidas por login/login-voz

-- Sin escritura directa para nadie del lado del cliente
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
-- Tablas que el navegador nunca ve (RLS activa y sin políticas = cero filas)
revoke all on public.credenciales, public.plantillas_biometricas, public.retos_ingreso, public.sesiones_emitidas from anon, authenticated;
-- La página pública no lee tablas: usa la función /api/verificar
revoke select on all tables in schema public from anon;

-- perfiles: columnas visibles (los datos cifrados no salen)
revoke select on public.perfiles from authenticated;
grant select (usuario_id, nombre_completo, correo, rol, creado_en) on public.perfiles to authenticated;
create policy perfiles_propio on public.perfiles for select to authenticated
  using (usuario_id = public.uid_sesion());
create policy perfiles_estudiantes_para_aprobadores on public.perfiles for select to authenticated
  using (rol = 'estudiante' and public.rol_actual() in ('profesor','director'));
create policy perfiles_auditor on public.perfiles for select to authenticated
  using (public.rol_actual() = 'auditor');

-- llaves_rsa: cada dueño lee la suya (necesita la privada cifrada para firmar)
create policy llaves_propias on public.llaves_rsa for select to authenticated
  using (usuario_id = public.uid_sesion());

-- plantillas_titulo: Director
create policy plantillas_titulo_director on public.plantillas_titulo for select to authenticated
  using (public.rol_actual() = 'director');

-- titulos
create policy titulos_estudiante on public.titulos for select to authenticated
  using (usuario_id = public.uid_sesion());
create policy titulos_roles_internos on public.titulos for select to authenticated
  using (public.rol_actual() in ('profesor','director','auditor'));

-- aprobaciones
create policy aprobaciones_internos on public.aprobaciones for select to authenticated
  using (public.rol_actual() in ('profesor','director','auditor'));
create policy aprobaciones_estudiante on public.aprobaciones for select to authenticated
  using (exists (select 1 from public.titulos t where t.titulo_id = aprobaciones.titulo_id and t.usuario_id = public.uid_sesion()));

-- configuracion_umbrales: todos los autenticados leen
create policy umbrales_lectura on public.configuracion_umbrales for select to authenticated using (public.uid_sesion() is not null);

-- bitacora: solo el Auditor lee
create policy bitacora_auditor on public.bitacora for select to authenticated
  using (public.rol_actual() = 'auditor');

-- Storage: bucket privado sin políticas para anon ni authenticated (solo las funciones lo usan)
insert into storage.buckets (id, name, public)
values ('titulos-esid', 'titulos-esid', false)
on conflict (id) do nothing;
