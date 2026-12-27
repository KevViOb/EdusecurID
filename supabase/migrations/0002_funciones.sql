-- EduSecurID · 0002 · Funciones, triggers y RPC (plan técnico §2.2)

-- Usuario de la sesión solo si la sesión la emitió EduSecurID (tabla sesiones_emitidas); si no, null
create or replace function public.uid_sesion() returns uuid
language sql stable security definer set search_path = public as $$
  select s.usuario_id from public.sesiones_emitidas s
   where s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
     and s.usuario_id = auth.uid()
$$;

-- Rol del usuario de la sesión (para RLS)
create or replace function public.rol_actual() returns text
language sql stable security definer set search_path = public as $$
  select rol from public.perfiles where usuario_id = public.uid_sesion()
$$;

-- Factor permitido por rol: firma→profesor, rostro→director, voz→auditor
create or replace function public.validar_factor_por_rol() returns trigger
language plpgsql set search_path = public as $$
declare v_rol text;
begin
  select rol into v_rol from perfiles where usuario_id = new.usuario_id;
  if (new.factor, v_rol) not in (('firma','profesor'), ('rostro','director'), ('voz','auditor')) then
    raise exception 'FACTOR_NO_CORRESPONDE_AL_ROL' using errcode = 'ES403';
  end if;
  return new;
end $$;
create trigger plantillas_factor_rol before insert on public.plantillas_biometricas
  for each row execute function public.validar_factor_por_rol();
create trigger llaves_factor_rol before insert on public.llaves_rsa
  for each row execute function public.validar_factor_por_rol();

-- Bitácora encadenada. El candado serializa las inserciones concurrentes y el id
-- se toma después del candado, así el orden de evento_id coincide con la cadena.
create or replace function public.bitacora_encadenar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_previo text;
begin
  perform pg_advisory_xact_lock(hashtext('esid_bitacora'));
  select hash_actual into v_previo from bitacora order by evento_id desc limit 1;
  new.evento_id   := nextval('public.bitacora_evento_seq');
  new.creado_en   := clock_timestamp();
  new.hash_previo := coalesce(v_previo, repeat('0', 128));
  new.hash_actual := encode(sha512(convert_to(
      new.hash_previo || '|' || new.evento_id || '|' || coalesce(new.usuario_id::text, '-') || '|' ||
      new.accion || '|' || new.detalle::text || '|' ||
      to_char(new.creado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'UTF8')), 'hex');
  return new;
end $$;
create trigger bitacora_antes_insertar before insert on public.bitacora
  for each row execute function public.bitacora_encadenar();

create or replace function public.bitacora_inmutable() returns trigger
language plpgsql as $$
begin
  raise exception 'BITACORA_SOLO_INSERCION' using errcode = 'ES403';
end $$;
create trigger bitacora_sin_cambios before update or delete on public.bitacora
  for each row execute function public.bitacora_inmutable();
create trigger bitacora_sin_truncate before truncate on public.bitacora
  for each statement execute function public.bitacora_inmutable();

-- Registrar un evento (lo llaman las funciones de Netlify y las RPC)
create or replace function public.registrar_evento(p_usuario_id uuid, p_accion text, p_detalle jsonb)
returns bigint language sql security definer set search_path = public as $$
  insert into bitacora (usuario_id, accion, detalle) values (p_usuario_id, p_accion, coalesce(p_detalle, '{}'))
  returning evento_id
$$;

-- Verifica la cadena completa; devuelve el primer evento roto o null
create or replace function public.verificar_bitacora() returns bigint
language plpgsql stable security definer set search_path = public as $$
declare r record; v_previo text := repeat('0', 128); v_calc text;
begin
  for r in select * from bitacora order by evento_id loop
    v_calc := encode(sha512(convert_to(
      r.hash_previo || '|' || r.evento_id || '|' || coalesce(r.usuario_id::text, '-') || '|' ||
      r.accion || '|' || r.detalle::text || '|' ||
      to_char(r.creado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'UTF8')), 'hex');
    if r.hash_previo <> v_previo or r.hash_actual <> v_calc then return r.evento_id; end if;
    v_previo := r.hash_actual;
  end loop;
  return null;
end $$;

-- Intento fallido de contraseña: contador atómico (D3, D4)
create or replace function public.registrar_intento_fallido(p_usuario_id uuid)
returns table (intentos smallint, bloqueado_hasta timestamptz)
language sql security definer set search_path = public as $$
  update credenciales c
     set intentos_fallidos = case when c.intentos_fallidos + 1 >= 5 then 0 else c.intentos_fallidos + 1 end,
         bloqueado_hasta   = case when c.intentos_fallidos + 1 >= 5 then now() + interval '1 minute'
                                  else c.bloqueado_hasta end,
         actualizado_en    = now()
   where c.usuario_id = p_usuario_id
  returning c.intentos_fallidos, c.bloqueado_hasta
$$;

-- Reserva atómica del intento ANTES del PBKDF2: así N peticiones en paralelo no prueban N contraseñas.
-- Devuelve 'ok', 'bloqueada' (ya estaba) o 'bloqueo_nuevo' (este intento es el sexto tras 5 fallos).
create or replace function public.reservar_intento(p_usuario_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select intentos_fallidos, bloqueado_hasta into c from credenciales where usuario_id = p_usuario_id for update;
  if not found then return 'sin_cuenta'; end if;
  if c.bloqueado_hasta > now() then return 'bloqueada'; end if;
  if c.intentos_fallidos >= 5 then
    update credenciales set intentos_fallidos = 0, bloqueado_hasta = now() + interval '1 minute', actualizado_en = now()
     where usuario_id = p_usuario_id;
    delete from sesiones_emitidas where usuario_id = p_usuario_id;
    return 'bloqueo_nuevo';
  end if;
  update credenciales set intentos_fallidos = c.intentos_fallidos + 1, actualizado_en = now() where usuario_id = p_usuario_id;
  return 'ok';
end $$;

-- Ingreso correcto: pone el contador en 0 solo si nadie bloqueó la cuenta mientras se derivaba
create or replace function public.confirmar_ingreso(p_usuario_id uuid) returns boolean
language sql security definer set search_path = public as $$
  with r as (
    update credenciales set intentos_fallidos = 0, bloqueado_hasta = null, actualizado_en = now()
     where usuario_id = p_usuario_id and (bloqueado_hasta is null or bloqueado_hasta <= now())
    returning 1)
  select exists (select 1 from r)
$$;

-- Consumir un reto de voz: una sola vez y sin vencer
create or replace function public.consumir_reto(p_reto_id uuid, p_usuario_id uuid) returns bytea
language sql security definer set search_path = public as $$
  update retos_ingreso set usado_en = now()
   where reto_id = p_reto_id and usuario_id = p_usuario_id
     and usado_en is null and expira_en > now()
  returning reto
$$;

-- Aprobación atómica con bloqueo optimista (D3, D5)
create or replace function public.aprobar_titulo(
  p_titulo_id uuid, p_version integer, p_usuario_id uuid, p_factor text, p_llave_rsa_id uuid,
  p_puntaje numeric, p_contingencia boolean, p_firma_rsa bytea)
returns table (estado text, version integer)
language plpgsql security definer set search_path = public as $$
declare v_rol text; v_desde text; v_hacia text;
begin
  select rol into v_rol from perfiles where usuario_id = p_usuario_id;
  if v_rol = 'profesor' and p_factor = 'firma' then
    v_desde := 'pendiente';          v_hacia := 'aprobado_profesor';
  elsif v_rol = 'director' and p_factor = 'rostro' then
    v_desde := 'aprobado_profesor';  v_hacia := 'emitido';
  else
    raise exception 'ROL_O_FACTOR_INVALIDO' using errcode = 'ES403';
  end if;

  perform 1 from llaves_rsa
   where llave_rsa_id = p_llave_rsa_id and usuario_id = p_usuario_id and factor = p_factor;
  if not found then raise exception 'LLAVE_INVALIDA' using errcode = 'ES403'; end if;

  update titulos t set estado = v_hacia, version = t.version + 1
   where t.titulo_id = p_titulo_id and t.version = p_version and t.estado = v_desde;
  if not found then
    -- La excepción deshace la transacción: el evento «conflicto_version» lo registra
    -- la función de Netlify al recibir este error, en una llamada aparte.
    raise exception 'CONFLICTO_VERSION' using errcode = 'ES409';
  end if;

  insert into aprobaciones (titulo_id, usuario_id, llave_rsa_id, factor, puntaje, contingencia, firma_rsa)
  values (p_titulo_id, p_usuario_id, p_llave_rsa_id, p_factor, p_puntaje, p_contingencia, p_firma_rsa);

  perform registrar_evento(p_usuario_id, case when p_contingencia then 'contingencia' else 'aprobacion' end,
    jsonb_build_object('titulo_id', p_titulo_id, 'factor', p_factor, 'puntaje', p_puntaje, 'nuevo_estado', v_hacia));

  return query select t.estado, t.version from titulos t where t.titulo_id = p_titulo_id;
end $$;

-- Ajuste de umbral con + / − (D6), con bloqueo optimista
create or replace function public.ajustar_umbral(p_factor text, p_delta numeric, p_version integer, p_usuario_id uuid)
returns table (umbral numeric, version integer)
language plpgsql security definer set search_path = public as $$
begin
  if p_delta not in (-5, 5) then raise exception 'DELTA_INVALIDO' using errcode = 'ES400'; end if;
  return query
  update configuracion_umbrales c
     set umbral = least(95, greatest(10, c.umbral + p_delta)), version = c.version + 1,
         usuario_id = p_usuario_id, actualizado_en = now()
   where c.factor = p_factor and c.version = p_version
  returning c.umbral, c.version;
  if not found then raise exception 'CONFLICTO_VERSION' using errcode = 'ES409'; end if;
  perform registrar_evento(p_usuario_id, 'umbral_ajustado',
    jsonb_build_object('factor', p_factor, 'delta', p_delta));
end $$;

-- Revocación (Auditor)
create or replace function public.revocar_titulo(p_titulo_id uuid, p_version integer, p_usuario_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update titulos set estado = 'revocado', revocado_en = now(), version = version + 1
   where titulo_id = p_titulo_id and version = p_version and estado <> 'revocado';
  if not found then raise exception 'CONFLICTO_VERSION' using errcode = 'ES409'; end if;
  perform registrar_evento(p_usuario_id, 'revocacion',
    jsonb_build_object('titulo_id', p_titulo_id, 'motivo', left(p_motivo, 200)));
end $$;

-- Ninguna de estas RPC se puede llamar desde el navegador: solo con la clave secreta
revoke execute on function public.registrar_evento, public.verificar_bitacora,
  public.registrar_intento_fallido, public.reservar_intento, public.confirmar_ingreso,
  public.consumir_reto, public.aprobar_titulo, public.ajustar_umbral, public.revocar_titulo
  from public, anon, authenticated;
grant execute on function public.registrar_evento, public.verificar_bitacora,
  public.registrar_intento_fallido, public.reservar_intento, public.confirmar_ingreso,
  public.consumir_reto, public.aprobar_titulo, public.ajustar_umbral, public.revocar_titulo
  to service_role;

-- Número correlativo del título para el PDF (ESID-AAAA-NNNNNN)
create or replace function public.siguiente_numero_titulo() returns bigint
language sql security definer set search_path = public as $$
  select nextval('public.titulo_numero_seq')
$$;
revoke execute on function public.siguiente_numero_titulo from public, anon, authenticated;
grant execute on function public.siguiente_numero_titulo to service_role;
