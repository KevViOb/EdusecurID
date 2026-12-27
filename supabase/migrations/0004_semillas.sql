-- EduSecurID · 0004 · Semillas
-- Los usuarios de demostración NO van aquí: los crea scripts/sembrar-demo.mjs
-- con contraseñas leídas de variables de entorno locales.

-- Umbrales bajos para la demo por Teams (D6). El Auditor los ajusta con + y −.
insert into public.configuracion_umbrales (factor, umbral) values
  ('firma', 35), ('rostro', 50), ('voz', 40)
on conflict (factor) do nothing;

-- Plantilla de título como la referencia aprobada por Kev (plan §3.2).
-- Los firmantes y sus trazos se completan con scripts/sembrar-demo.mjs.
insert into public.plantillas_titulo (nombre, contenido_base) values (
  'Especialista en Operaciones y Mejora de Procesos',
  jsonb_build_object(
    'grado', 'TÍTULO PROFESIONAL',
    'nombre_titulo', jsonb_build_array('ESPECIALISTA EN OPERACIONES', 'Y MEJORA DE PROCESOS'),
    'competencias', 'Gestión Estratégica · Optimización · Eficiencia Operativa',
    'institucion', 'EduSecurID',
    'firmantes', jsonb_build_object(
      'profesor', jsonb_build_object('nombre', 'Profesor', 'cargo', 'Profesor'),
      'director', jsonb_build_object('nombre', 'Director', 'cargo', 'Director Académico')
    )
  )
) on conflict (nombre) do nothing;
