-- EduSecurID · 0001 · Tablas
-- Regla de nombres: el usuario es siempre usuario_id; los demás ids son descriptivos.

-- Perfiles: un registro por usuario de Supabase Auth
create table public.perfiles (
  usuario_id               uuid primary key references auth.users(id) on delete cascade,
  nombre_completo          text not null check (char_length(nombre_completo) between 3 and 120),
  correo                   text not null unique check (correo = lower(correo)),
  rol                      text not null check (rol in ('estudiante','profesor','director','auditor')),
  datos_sensibles_cifrados bytea,                -- cédula y teléfono, AES-256-GCM (clave HKDF "esid/datos/v1")
  datos_nonce              bytea check (datos_nonce is null or octet_length(datos_nonce) = 12),
  creado_en                timestamptz not null default now()
);

-- Contraseña (S1). Solo la tocan las funciones de Netlify.
create table public.credenciales (
  usuario_id          uuid primary key references public.perfiles(usuario_id) on delete cascade,
  hash_pbkdf2         bytea not null check (octet_length(hash_pbkdf2) = 64),   -- PBKDF2-SHA-512
  sal                 bytea not null check (octet_length(sal) >= 16),
  iteraciones         integer not null check (iteraciones >= 1200000),
  contrasena_temporal boolean not null default true,
  intentos_fallidos   smallint not null default 0 check (intentos_fallidos between 0 and 5),
  bloqueado_hasta     timestamptz,
  actualizado_en      timestamptz not null default now()
);

-- Plantillas biométricas cifradas con la AES derivada de la clave maestra
create table public.plantillas_biometricas (
  plantilla_biometrica_id uuid primary key default gen_random_uuid(),
  usuario_id              uuid not null references public.perfiles(usuario_id) on delete cascade,
  factor                  text not null check (factor in ('firma','rostro','voz')),
  plantilla_cifrada       bytea not null,
  nonce_aes_gcm           bytea not null check (octet_length(nonce_aes_gcm) = 12),
  creado_en               timestamptz not null default now(),
  unique (usuario_id, factor)
);

-- Pares RSA 1024 (A1, A2, A3). Privada cifrada con la clave del PIN (S2).
create table public.llaves_rsa (
  llave_rsa_id    uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null references public.perfiles(usuario_id) on delete cascade,
  factor          text not null check (factor in ('firma','rostro','voz')),
  llave_publica   text not null,                 -- SPKI en base64
  privada_cifrada bytea not null,                -- PKCS#8 cifrado con AES-256-GCM
  nonce_aes_gcm   bytea not null check (octet_length(nonce_aes_gcm) = 12),
  sal_pin         bytea not null check (octet_length(sal_pin) >= 16),
  iteraciones_pin integer not null check (iteraciones_pin >= 1200000),
  bits            smallint not null default 1024 check (bits = 1024),
  creado_en       timestamptz not null default now(),
  unique (usuario_id, factor)                    -- se genera una sola vez (D1)
);

-- Retos de ingreso del Auditor (D1, T6)
create table public.retos_ingreso (
  reto_id    uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfiles(usuario_id) on delete cascade,
  reto       bytea not null check (octet_length(reto) = 32),
  expira_en  timestamptz not null default now() + interval '2 minutes',
  usado_en   timestamptz,
  creado_en  timestamptz not null default now()
);
create index retos_ingreso_usuario_idx on public.retos_ingreso (usuario_id, creado_en desc);

create table public.plantillas_titulo (
  plantilla_titulo_id uuid primary key default gen_random_uuid(),
  nombre              text not null unique,
  contenido_base      jsonb not null,            -- nombre del título, competencias y firmantes
  creado_en           timestamptz not null default now()
);

create table public.titulos (
  titulo_id           uuid primary key default gen_random_uuid(),
  usuario_id          uuid not null references public.perfiles(usuario_id),   -- estudiante
  plantilla_titulo_id uuid not null references public.plantillas_titulo(plantilla_titulo_id),
  contenido           jsonb not null,
  hash_sha512         text not null check (hash_sha512 ~ '^[0-9a-f]{128}$'),  -- SHA-512 del PDF
  estado              text not null default 'pendiente'
                      check (estado in ('pendiente','aprobado_profesor','emitido','revocado')),
  version             integer not null default 1 check (version >= 1),
  revocado_en         timestamptz,
  ruta_esid           text not null unique,      -- objeto en Storage: titulos/<titulo_id>.esid
  codigo_qr           text not null unique check (codigo_qr ~ '^[A-Za-z0-9_-]{22}$'),  -- 128 bits
  creado_en           timestamptz not null default now(),
  check ((estado = 'revocado') = (revocado_en is not null))
);
-- Evita títulos duplicados por doble clic en «Generar»
create unique index titulos_unico_vigente
  on public.titulos (usuario_id, plantilla_titulo_id) where estado <> 'revocado';

create table public.aprobaciones (
  aprobacion_id uuid primary key default gen_random_uuid(),
  titulo_id     uuid not null references public.titulos(titulo_id),
  usuario_id    uuid not null references public.perfiles(usuario_id),          -- aprobador
  llave_rsa_id  uuid not null references public.llaves_rsa(llave_rsa_id),
  factor        text not null check (factor in ('firma','rostro')),
  puntaje       numeric(5,2) check (puntaje between 0 and 100),
  contingencia  boolean not null default false,
  firma_rsa     bytea not null check (octet_length(firma_rsa) = 128),          -- 1024 bits
  aprobado_en   timestamptz not null default now(),
  unique (titulo_id, factor),
  check (contingencia or puntaje is not null)
);

create table public.configuracion_umbrales (
  factor         text primary key check (factor in ('firma','rostro','voz')),
  umbral         numeric(5,2) not null check (umbral between 10 and 95),
  version        integer not null default 1,
  usuario_id     uuid references public.perfiles(usuario_id),                  -- último auditor
  actualizado_en timestamptz not null default now()
);

create sequence public.bitacora_evento_seq;
create table public.bitacora (
  evento_id   bigint primary key,                -- lo asigna el trigger, ya con el candado tomado
  usuario_id  uuid references public.perfiles(usuario_id),
  accion      text not null check (accion ~ '^[a-z_]{3,40}$'),
  detalle     jsonb not null default '{}'::jsonb,
  hash_previo text not null check (hash_previo ~ '^[0-9a-f]{128}$'),
  hash_actual text not null unique check (hash_actual ~ '^[0-9a-f]{128}$'),
  creado_en   timestamptz not null
);

-- Número visible del título (ESID-AAAA-NNNNNN). Lo pide la función crear-titulo.
create sequence public.titulo_numero_seq;

-- Sesiones emitidas por la función login/login-voz (T5). Solo estas sesiones valen:
-- una sesión que alguien obtenga directo de Supabase Auth (contraseña propia de Auth o enlace mágico)
-- no aparece aquí, así que RLS y las funciones la rechazan. Borrar las filas de un usuario cierra sus sesiones.
create table public.sesiones_emitidas (
  session_id uuid primary key,
  usuario_id uuid not null references public.perfiles(usuario_id) on delete cascade,
  creado_en  timestamptz not null default now()
);
create index sesiones_emitidas_usuario_idx on public.sesiones_emitidas (usuario_id);
