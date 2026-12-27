-- Pruebas de la etapa 1 (criterio «hecho» del plan, E1).
-- Cada bloque lanza una excepción si algo no se cumple.
\set ON_ERROR_STOP on

-- Usuarios ficticios de prueba
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a','auditor@prueba.test'),
  ('00000000-0000-0000-0000-00000000000b','profesor@prueba.test'),
  ('00000000-0000-0000-0000-00000000000c','director@prueba.test'),
  ('00000000-0000-0000-0000-00000000000d','estudiante@prueba.test'),
  ('00000000-0000-0000-0000-00000000000e','otro@prueba.test');
insert into perfiles (usuario_id, nombre_completo, correo, rol) values
  ('00000000-0000-0000-0000-00000000000a','Auditor Prueba','auditor@prueba.test','auditor'),
  ('00000000-0000-0000-0000-00000000000b','Profesor Prueba','profesor@prueba.test','profesor'),
  ('00000000-0000-0000-0000-00000000000c','Director Prueba','director@prueba.test','director'),
  ('00000000-0000-0000-0000-00000000000d','Estudiante Prueba','estudiante@prueba.test','estudiante'),
  ('00000000-0000-0000-0000-00000000000e','Otro Estudiante','otro@prueba.test','estudiante');

-- El factor tiene que corresponder al rol
do $$ begin
  insert into llaves_rsa (usuario_id, factor, llave_publica, privada_cifrada, nonce_aes_gcm, sal_pin, iteraciones_pin)
  values ('00000000-0000-0000-0000-00000000000b','rostro','x','\x00', '\x000000000000000000000000', '\x00000000000000000000000000000000', 1200000);
  raise exception 'FALLO: aceptó rostro para un profesor';
exception when sqlstate 'ES403' then null; end $$;

insert into llaves_rsa (llave_rsa_id, usuario_id, factor, llave_publica, privada_cifrada, nonce_aes_gcm, sal_pin, iteraciones_pin) values
  ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','firma','x','\x00','\x000000000000000000000000','\x00000000000000000000000000000000',1200000),
  ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000c','rostro','x','\x00','\x000000000000000000000000','\x00000000000000000000000000000000',1200000);

-- Menos de 1.200.000 iteraciones se rechaza
do $$ begin
  insert into credenciales (usuario_id, hash_pbkdf2, sal, iteraciones)
  values ('00000000-0000-0000-0000-00000000000d', decode(repeat('00',64),'hex'), decode(repeat('00',16),'hex'), 1000000);
  raise exception 'FALLO: aceptó menos de 1.200.000 iteraciones';
exception when check_violation then null; end $$;

-- Título de prueba
insert into titulos (titulo_id, usuario_id, plantilla_titulo_id, contenido, hash_sha512, ruta_esid, codigo_qr)
select '20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000d', plantilla_titulo_id,
       '{}'::jsonb, repeat('a',128), 'titulos/20000000-0000-0000-0000-000000000001.esid', 'AAAAAAAAAAAAAAAAAAAAAA'
from plantillas_titulo limit 1;

-- Doble título vigente para el mismo estudiante y plantilla: rechazado
do $$ begin
  insert into titulos (usuario_id, plantilla_titulo_id, contenido, hash_sha512, ruta_esid, codigo_qr)
  select '00000000-0000-0000-0000-00000000000d', plantilla_titulo_id, '{}'::jsonb, repeat('b',128), 'otra', 'BBBBBBBBBBBBBBBBBBBBBB'
  from plantillas_titulo limit 1;
  raise exception 'FALLO: aceptó un título duplicado';
exception when unique_violation then null; end $$;

-- Director antes que el Profesor: conflicto
do $$ begin
  perform aprobar_titulo('20000000-0000-0000-0000-000000000001', 1, '00000000-0000-0000-0000-00000000000c', 'rostro',
    '10000000-0000-0000-0000-000000000002', 80, false, decode(repeat('11',128),'hex'));
  raise exception 'FALLO: el director aprobó antes que el profesor';
exception when sqlstate 'ES409' then null; end $$;

-- Flujo correcto: profesor y luego director
do $$ declare r record; begin
  select * into r from aprobar_titulo('20000000-0000-0000-0000-000000000001', 1, '00000000-0000-0000-0000-00000000000b', 'firma',
    '10000000-0000-0000-0000-000000000001', 72.5, false, decode(repeat('11',128),'hex'));
  if r.estado <> 'aprobado_profesor' or r.version <> 2 then raise exception 'FALLO: estado %', r.estado; end if;
end $$;

-- Segunda aprobación del profesor con la versión vieja: conflicto (doble clic)
do $$ begin
  perform aprobar_titulo('20000000-0000-0000-0000-000000000001', 1, '00000000-0000-0000-0000-00000000000b', 'firma',
    '10000000-0000-0000-0000-000000000001', 72.5, false, decode(repeat('11',128),'hex'));
  raise exception 'FALLO: aceptó la doble aprobación';
exception when sqlstate 'ES409' then null; end $$;

do $$ declare r record; begin
  select * into r from aprobar_titulo('20000000-0000-0000-0000-000000000001', 2, '00000000-0000-0000-0000-00000000000c', 'rostro',
    '10000000-0000-0000-0000-000000000002', 61, false, decode(repeat('22',128),'hex'));
  if r.estado <> 'emitido' or r.version <> 3 then raise exception 'FALLO: estado %', r.estado; end if;
end $$;

-- Umbral: + con versión correcta, luego conflicto con la vieja, y límites
do $$ declare r record; begin
  select * into r from ajustar_umbral('firma', 5, 1, '00000000-0000-0000-0000-00000000000a');
  if r.umbral <> 40 or r.version <> 2 then raise exception 'FALLO: umbral %', r.umbral; end if;
  begin
    perform ajustar_umbral('firma', 5, 1, '00000000-0000-0000-0000-00000000000a');
    raise exception 'FALLO: aceptó versión vieja del umbral';
  exception when sqlstate 'ES409' then null; end;
  begin
    perform ajustar_umbral('firma', 7, 2, '00000000-0000-0000-0000-00000000000a');
    raise exception 'FALLO: aceptó delta 7';
  exception when sqlstate 'ES400' then null; end;
end $$;

-- Intentos fallidos: al quinto se bloquea 1 minuto
insert into credenciales (usuario_id, hash_pbkdf2, sal, iteraciones)
values ('00000000-0000-0000-0000-00000000000d', decode(repeat('00',64),'hex'), decode(repeat('00',16),'hex'), 1200000);
do $$ declare r record; i int; begin
  for i in 1..5 loop select * into r from registrar_intento_fallido('00000000-0000-0000-0000-00000000000d'); end loop;
  if r.bloqueado_hasta is null or r.bloqueado_hasta < now() + interval '50 seconds' then raise exception 'FALLO: no bloqueó'; end if;
end $$;

-- Reserva de intentos: 5 pasan, el sexto bloquea, y confirmar no desbloquea una cuenta bloqueada
update credenciales set intentos_fallidos = 0, bloqueado_hasta = null where usuario_id = '00000000-0000-0000-0000-00000000000d';
do $$ declare i int; r text; begin
  for i in 1..5 loop
    if reservar_intento('00000000-0000-0000-0000-00000000000d') <> 'ok' then raise exception 'FALLO: reserva % rechazada', i; end if;
  end loop;
  if reservar_intento('00000000-0000-0000-0000-00000000000d') <> 'bloqueo_nuevo' then raise exception 'FALLO: la sexta no bloqueó'; end if;
  if reservar_intento('00000000-0000-0000-0000-00000000000d') <> 'bloqueada' then raise exception 'FALLO: no sigue bloqueada'; end if;
  if confirmar_ingreso('00000000-0000-0000-0000-00000000000d') then raise exception 'FALLO: confirmó con la cuenta bloqueada'; end if;
end $$;

-- Reto de voz: se consume una sola vez
insert into retos_ingreso (reto_id, usuario_id, reto) values
  ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', decode(repeat('ab',32),'hex'));
do $$ begin
  if consumir_reto('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a') is null then raise exception 'FALLO: primer uso'; end if;
  if consumir_reto('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a') is not null then raise exception 'FALLO: segundo uso aceptado'; end if;
end $$;

-- Bitácora: solo inserción y cadena íntegra
do $$ begin
  update bitacora set accion = 'alterada' where evento_id = 1;
  raise exception 'FALLO: permitió UPDATE en bitácora';
exception when sqlstate 'ES403' then null; end $$;
do $$ begin
  delete from bitacora;
  raise exception 'FALLO: permitió DELETE en bitácora';
exception when sqlstate 'ES403' then null; end $$;
do $$ begin
  if (select count(*) from bitacora) < 3 then raise exception 'FALLO: faltan eventos'; end if;
  if verificar_bitacora() is not null then raise exception 'FALLO: cadena rota %', verificar_bitacora(); end if;
end $$;

-- Revocación con versión
do $$ begin
  perform revocar_titulo('20000000-0000-0000-0000-000000000001', 3, '00000000-0000-0000-0000-00000000000a', 'prueba');
  if (select estado from titulos where titulo_id = '20000000-0000-0000-0000-000000000001') <> 'revocado' then raise exception 'FALLO: no revocó'; end if;
end $$;

-- RLS: matriz de lectura por rol
-- Sesiones emitidas por login (la de 0e se deja sin registrar para probar el rechazo)
insert into sesiones_emitidas (session_id, usuario_id)
select ('40000000-0000-0000-0000-0000000000' || right(usuario_id::text, 2))::uuid, usuario_id
from perfiles where usuario_id <> '00000000-0000-0000-0000-00000000000e';

create or replace function pg_temp.contar_como(p_rol text, p_sub text, p_tabla text) returns bigint language plpgsql as $$
declare n bigint; begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub,''), true);
  perform set_config('request.jwt.claims', case when p_sub is null then '' else
    json_build_object('sub', p_sub, 'session_id', '40000000-0000-0000-0000-0000000000' || right(p_sub, 2))::text end, true);
  execute format('set local role %I', p_rol);
  execute format('select count(*) from %s', p_tabla) into n;
  reset role;
  return n;
exception when insufficient_privilege then reset role; return -1; end $$;

do $$ declare n bigint; begin
  -- estudiante: solo su perfil y sus títulos; nada de bitácora ni credenciales
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000d','public.titulos') <> 1 then raise exception 'FALLO RLS: títulos del estudiante'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000e','public.titulos') <> 0 then raise exception 'FALLO RLS: otro estudiante ve títulos ajenos'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000d','public.bitacora') <> 0 then raise exception 'FALLO RLS: estudiante ve bitácora'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000d','public.credenciales') <> -1 then raise exception 'FALLO RLS: credenciales visibles'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000b','public.plantillas_biometricas') <> -1 then raise exception 'FALLO RLS: plantillas visibles'; end if;
  -- profesor: su perfil + estudiantes (3), todos los títulos; solo su llave
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000b','public.titulos') <> 1 then raise exception 'FALLO RLS: profesor títulos'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000b','public.llaves_rsa') <> 1 then raise exception 'FALLO RLS: profesor llaves'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000b','public.plantillas_titulo') <> 0 then raise exception 'FALLO RLS: profesor ve plantillas'; end if;
  -- auditor: toda la bitácora y todos los perfiles
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000a','public.bitacora') <> (select count(*) from bitacora) then raise exception 'FALLO RLS: auditor bitácora'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000a','public.perfiles') <> 5 then raise exception 'FALLO RLS: auditor perfiles'; end if;
  -- sesión que no emitió EduSecurID (p. ej. contraseña propia de Supabase Auth): no ve ni su perfil
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000e','public.perfiles') <> 0 then raise exception 'FALLO RLS: sesión no emitida ve perfiles'; end if;
  if pg_temp.contar_como('authenticated','00000000-0000-0000-0000-00000000000e','public.configuracion_umbrales') <> 0 then raise exception 'FALLO RLS: sesión no emitida ve umbrales'; end if;
  -- visitante anónimo: nada
  if pg_temp.contar_como('anon', null,'public.titulos') <> -1 then raise exception 'FALLO RLS: anon ve títulos'; end if;
end $$;

-- Escritura desde el navegador: rechazada
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d', true);
  set local role authenticated;
  update perfiles set rol = 'auditor' where usuario_id = auth.uid();
  raise exception 'FALLO: el estudiante pudo cambiar su rol';
exception when insufficient_privilege then reset role; end $$;
do $$ begin
  set local role authenticated;
  perform registrar_evento(null, 'prueba_x', '{}');
  raise exception 'FALLO: authenticated pudo llamar una RPC interna';
exception when insufficient_privilege then reset role; end $$;

select 'ETAPA 1: TODAS LAS PRUEBAS SQL PASARON' as resultado;
